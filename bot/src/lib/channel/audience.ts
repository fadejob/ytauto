import "server-only";
import { getGeminiKeys } from "../config";
import { sql, withAccount } from "../db";
import { geminiGenerate, responseJson } from "../gemini";
import type { AudienceIdea, AudienceInsights, AudienceState, AudienceVideo } from "../types";
import { youtubeAccessToken, youtubeCredentials } from "../youtube";
import { generateSuggestions } from "./suggest";
import { fetchChannel, fetchRecentIds, fetchThumbnail, fetchTopComments, fetchVideos, type VideoMeta } from "./youtube-data";
import { describeError } from "../errors";

/**
 * Auditoriya tahlili - FAQAT foydalanuvchi bosganda (avtomatik ishlamaydi). Oxirgi 50 video statistikasidan auditoriyaga eng
 * yoqqan (layk va izoh) videolar tanlanadi; Gemini har birining videosini, muqovasini va eng mashhur izohlarini ko'rib chiqadi.
 * Natija: lo'nda xulosalar, auditoriya talablari, har taraflama dizayn prompti va 2 ta yangi mavzu. Keyin shu talablar asosida
 * 5 ta g'oya yangilanadi. Natija tahlil vaqti bilan saqlanadi; qayta o'rganilganda eskisi to'liq almashtiriladi.
 *
 * Saqlanadi: shared_settings['channel.audience:<kanal id>'] = AudienceState (JSON).
 */
const KEY = (ch: string) => `channel.audience:${ch}`;
const RUNNING_TTL_MS = 10 * 60_000;
const SCAN = 50;
const TOP = 3;
const MAX_VIDEO_SEC = 480;

type GeminiKeys = Awaited<ReturnType<typeof getGeminiKeys>>;

const EMPTY: AudienceState = { status: "none", error: null, startedAt: null, insights: null };

export async function readAudience(ch: string): Promise<AudienceState> {
  if (!ch) return EMPTY;
  const [r] = await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${KEY(ch)}`;
  if (!r) return EMPTY;
  try {
    const s = JSON.parse(r.value as string) as AudienceState;
    // Server o'chib qolgan "running" - eskirgan deb hisoblanadi.
    if (s.status === "running" && Date.now() - new Date(s.startedAt ?? 0).getTime() > RUNNING_TTL_MS)
      return { ...s, status: s.insights ? "idle" : "failed", error: s.error ?? "Tahlil tugamay to'xtab qoldi — qayta urinib ko'ring." };
    return s;
  } catch { return EMPTY; }
}

async function writeAudience(ch: string, s: AudienceState) {
  await sql()`
    INSERT INTO ytauto.shared_settings(key, value, updated_at_utc) VALUES (${KEY(ch)}, ${JSON.stringify(s)}, now())
    ON CONFLICT (account_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at_utc = now()`;
}

export const audienceRunning = (s: AudienceState) => s.status === "running";

// ------------------------------------------------------------------ Gemini sxemalari
const S = (description?: string) => ({ type: "STRING", ...(description ? { description } : {}) });
const A = (description: string) => ({ type: "ARRAY", items: { type: "STRING" }, description });

const VIDEO_SCHEMA = {
  type: "OBJECT",
  properties: {
    topic: S("what the video is about, in Uzbek (Latin script), one short sentence"),
    whyItWorked: S("why this video got more likes and comments than others: concrete reasons from the content, title, thumbnail and comments; Uzbek (Latin), 1-3 sentences"),
    titleFormula: S("the reusable title formula, e.g. 'Question about X + surprising number'; English"),
    hook: S("the opening line(s) of the video, as spoken; English"),
    thumbnail: S("thumbnail design in detail: composition, main subject, faces/emotion, text on it (exact words, font weight, size, colour), colours, contrast, background, arrows/icons; English"),
    visualStyle: S("in-video visual style: footage type, animation, palette, on-screen text, editing pace; English"),
    commentThemes: A("what viewers say in the comments: recurring reactions, questions, requests for next videos; Uzbek (Latin), max 5 short items"),
  },
  required: ["topic", "whyItWorked", "titleFormula", "hook", "thumbnail", "visualStyle", "commentThemes"],
};

const IDEA = {
  type: "OBJECT",
  properties: {
    title: S("ready YouTube title in English, max 80 characters, using a formula that worked on this channel"),
    topic: S("video topic in English, max 90 characters"),
    notes: S("what the video covers and its angle, in English, 1-3 sentences"),
    hook: S("the opening question spoken word for word in the first seconds: English, max 20 words, ends with ?"),
    reason: S("why this audience will like and comment on it, referring to the evidence; Uzbek (Latin), one sentence"),
    thumbnailPrompt: S("a complete image-generation prompt for this video's thumbnail in the channel's winning design style; English"),
  },
  required: ["title", "topic", "notes", "hook", "reason", "thumbnailPrompt"],
};

const SYNTH_SCHEMA = {
  type: "OBJECT",
  properties: {
    conclusions: A("4-6 precise, short conclusions about what this audience likes and engages with, each backed by numbers or examples from the data; Uzbek (Latin)"),
    audience: S("who the audience is and what they come for; Uzbek (Latin), 1-2 sentences"),
    wants: A("concrete audience requirements for the next videos (topics, angles, formats, length, tone); Uzbek (Latin), 3-6 items"),
    avoid: A("what the audience reacts to poorly (low likes/comments), with evidence; Uzbek (Latin), 0-4 items"),
    winningTopics: A("topic areas that get the most likes and comments; English, short labels, 2-6 items"),
    designPrompt: S("one comprehensive, reusable design prompt in English describing the winning thumbnail and visual style of this channel in full: composition, subject, facial emotion, text (word count, font, weight, case, colours, outline, placement), colour palette with hex codes where clear, contrast, background, lighting, icons/arrows, aspect ratio 16:9, what to avoid. Written so an image model or designer can reproduce the style for any new topic"),
    designNotes: A("the most important design rules in short form; Uzbek (Latin), 3-6 items"),
    ideas: { type: "ARRAY", items: IDEA, description: "exactly 2 new video ideas this audience will like and comment on" },
  },
  required: ["conclusions", "audience", "wants", "avoid", "winningTopics", "designPrompt", "designNotes", "ideas"],
};

type VideoPart = Pick<AudienceVideo, "topic" | "whyItWorked" | "titleFormula" | "hook" | "thumbnail" | "visualStyle" | "commentThemes">;
type Synth = Omit<AudienceInsights, "analyzedAt" | "videosScanned" | "topVideos">;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);
const pct = (v: VideoMeta) => (v.views > 0 ? ((v.likes + v.comments) / v.views) * 100 : 0);
/** Auditoriya faolligi: izoh laykdan "qimmatroq" (fikr bildirish ko'proq kuch talab qiladi). */
const score = (v: VideoMeta) => v.likes + v.comments * 4;

/** Eng ko'p layk/izoh olgan videolar; eng ko'p izohli video albatta kiradi. */
function pickTop(videos: VideoMeta[]): VideoMeta[] {
  const pool = videos.filter((v) => v.privacy === "public" && v.views > 0);
  const byScore = [...pool].sort((a, b) => score(b) - score(a));
  const mostCommented = [...pool].sort((a, b) => b.comments - a.comments)[0];
  const out = byScore.slice(0, TOP);
  if (mostCommented && !out.includes(mostCommented)) out[out.length - 1] = mostCommented;
  return out;
}

async function analyzeTop(v: VideoMeta, token: string, keys: GeminiKeys): Promise<AudienceVideo> {
  const [comments, thumb] = await Promise.all([fetchTopComments(token, v.id), fetchThumbnail(v.id)]);
  const base = {
    videoId: v.id, title: v.title, publishedAt: v.publishedAt, durationSec: v.durationSec, views: v.views, likes: v.likes, comments: v.comments,
    isShort: v.isShort, engagement: Math.round(pct(v) * 100) / 100,
  };
  const ask = (watch: boolean) =>
    `This is one of the videos the audience of a YouTube channel liked and commented on the most. Find out WHY.\n` +
    (watch ? "Watch the video (topic, hook, visuals, editing) " : "The video itself is not available; use the metadata ") +
    `and study the attached thumbnail image${thumb ? "" : " (not available - infer from the title)"} and the top comments.\n` +
    `Be concrete and specific to this video, no generic advice.\n\n` +
    `Title: ${v.title}\nPublished: ${v.publishedAt}\nDuration: ${v.durationSec}s${v.isShort ? " (Short)" : ""}\n` +
    `Views: ${v.views}, likes: ${v.likes}, comments: ${v.comments}, engagement: ${base.engagement}%\n` +
    `Tags: ${v.tags.slice(0, 15).join(", ") || "-"}\nDescription:\n${clip(v.description, 1200) || "-"}\n\n` +
    `Top comments (likes):\n${comments.map((c) => `- (${c.likes}) ${c.text}`).join("\n") || "- comments not available"}`;
  const img = thumb ? [{ inlineData: { mimeType: "image/jpeg", data: thumb } }] : [];
  const config = { temperature: 0.3, responseMimeType: "application/json", responseSchema: VIDEO_SCHEMA, thinkingConfig: { thinkingBudget: 1024 } };
  try {
    const part: Record<string, unknown> = { fileData: { fileUri: `https://www.youtube.com/watch?v=${v.id}` } };
    if (v.durationSec > MAX_VIDEO_SEC) part.videoMetadata = { startOffset: "0s", endOffset: `${MAX_VIDEO_SEC}s` };
    const { data } = await geminiGenerate(
      { contents: [{ role: "user", parts: [part, ...img, { text: ask(true) }] }], generationConfig: { ...config, mediaResolution: "MEDIA_RESOLUTION_LOW" } },
      { keys, timeoutMs: 150_000 },
    );
    return { ...base, source: "video", ...responseJson<VideoPart>(data) };
  } catch (e) {
    console.warn(`[audience] video ${v.id} ko'rilmadi, metadata bilan:`, e instanceof Error ? e.message : e);
  }
  const { data } = await geminiGenerate({ contents: [{ role: "user", parts: [...img, { text: ask(false) }] }], generationConfig: config }, { keys, timeoutMs: 90_000 });
  return { ...base, source: "metadata", ...responseJson<VideoPart>(data) };
}

async function synthesize(channel: { title: string; subscribers: number; description: string }, all: VideoMeta[], top: AudienceVideo[], keys: GeminiKeys): Promise<Synth> {
  const table = all
    .map((v) => `- ${v.title} | ${v.isShort ? "Short" : `${Math.round(v.durationSec / 60)} min`} | views ${v.views} | likes ${v.likes} | comments ${v.comments} | ${pct(v).toFixed(2)}%`)
    .join("\n");
  const prompt =
    `You are an audience analyst for the YouTube channel "${channel.title}" (${channel.subscribers} subscribers).\n` +
    `Goal: find out exactly what this audience likes, comments on and wants next; describe the winning design; suggest 2 new videos.\n` +
    `Base every point on the evidence below. Be precise and short, no generic YouTube advice. Uzbek texts in Latin script.\n\n` +
    `Channel description:\n${clip(channel.description, 1000) || "-"}\n\n` +
    `All recent videos (title | length | views | likes | comments | (likes+comments)/views):\n${table}\n\n` +
    `Deep analysis of the most liked / most commented videos:\n` +
    top.map((v, i) => `### Top ${i + 1}: ${v.title}\n${JSON.stringify({ views: v.views, likes: v.likes, comments: v.comments, engagement: v.engagement, topic: v.topic, whyItWorked: v.whyItWorked, titleFormula: v.titleFormula, hook: v.hook, thumbnail: v.thumbnail, visualStyle: v.visualStyle, commentThemes: v.commentThemes })}`).join("\n\n") +
    `\n\nThe 2 ideas must be new (not repeating any title above), follow what the audience demonstrably engages with, and use the winning title formula and design.`;
  const { data } = await geminiGenerate(
    { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, responseMimeType: "application/json", responseSchema: SYNTH_SCHEMA, thinkingConfig: { thinkingBudget: 2048 } } },
    { keys, timeoutMs: 120_000 },
  );
  const r = responseJson<Synth>(data);
  const idea = (i: Partial<AudienceIdea>): AudienceIdea => ({
    title: (i.title ?? "").trim(), topic: (i.topic ?? "").trim(), notes: (i.notes ?? "").trim(), hook: (i.hook ?? "").replace(/\s+/g, " ").trim(),
    reason: (i.reason ?? "").trim(), thumbnailPrompt: (i.thumbnailPrompt ?? "").trim(),
  });
  const list = (a?: string[]) => (a ?? []).map((x) => x.trim()).filter(Boolean);
  return {
    conclusions: list(r.conclusions), audience: (r.audience ?? "").trim(), wants: list(r.wants), avoid: list(r.avoid), winningTopics: list(r.winningTopics),
    designPrompt: (r.designPrompt ?? "").trim(), designNotes: list(r.designNotes),
    ideas: (r.ideas ?? []).map(idea).filter((i) => i.topic || i.title).slice(0, 2),
  };
}

/** Foydalanuvchi bosganda: tahlilni boshlash huquqi (kanal bo'yicha bitta). Hisob konteksti ichida. */
export async function startAudience(ch: string): Promise<boolean> {
  await sql()`SELECT 1 FROM ytauto.shared_settings WHERE key = ${KEY(ch)} FOR UPDATE`;
  const cur = await readAudience(ch);
  if (audienceRunning(cur)) return false;
  // Oldingi natija tahlil tugaguncha ko'rinib turadi; muvaffaqiyatli tugaganda to'liq almashtiriladi.
  await writeAudience(ch, { ...cur, status: "running", error: null, startedAt: new Date().toISOString() });
  return true;
}

/** Fon ishi (after): tahlil + 5 ta g'oyani yangilash. startAudience muvaffaqiyatli bo'lgandan keyin chaqiriladi. */
export async function runAudience(accountId: string, ch: string, opts: { guest?: boolean } = {}): Promise<void> {
  const prep = await withAccount(accountId, async () => ({ creds: await youtubeCredentials(), keys: await getGeminiKeys() }), { guest: opts.guest, channel: ch });
  try {
    if (!prep.creds || prep.creds.channelId !== ch) throw new Error("YouTube kanali ulanmagan yoki almashtirilgan.");
    if (!prep.keys.keys.length) throw new Error("Gemini API kaliti kiritilmagan (Sozlamalar → Gemini).");
    const token = await youtubeAccessToken(prep.creds);
    const channel = await fetchChannel(token);
    const all = await fetchVideos(token, await fetchRecentIds(token, channel.uploads, SCAN));
    const top = pickTop(all);
    if (!top.length) throw new Error("Kanalda hali ochiq (public) video yo'q — auditoriyani o'rganish uchun kamida bitta video kerak.");
    const topVideos = await Promise.all(top.map((v) => analyzeTop(v, token, prep.keys)));
    const synth = await synthesize(channel, all, topVideos, prep.keys);
    const insights: AudienceInsights = { analyzedAt: new Date().toISOString(), videosScanned: all.length, topVideos, ...synth };
    await withAccount(accountId, () => writeAudience(ch, { status: "idle", error: null, startedAt: null, insights }), { guest: opts.guest, channel: ch });
    // 5 ta g'oya shu auditoriya talablari asosida yangilanadi (eski ko'rib chiqilmaganlar o'rniga).
    try { await generateSuggestions(accountId, { guest: opts.guest, channelId: ch, audience: insights }); }
    catch (e) { console.error("[audience] g'oyalar:", e instanceof Error ? e.message : e); }
  } catch (e) {
    const msg = describeError(e);
    console.error("[audience] tahlil xatosi:", e);
    await withAccount(accountId, async () => {
      const cur = await readAudience(ch);
      await writeAudience(ch, { ...cur, status: "failed", error: msg.slice(0, 500), startedAt: null });
    }, { guest: opts.guest, channel: ch }).catch(() => {});
  }
}
