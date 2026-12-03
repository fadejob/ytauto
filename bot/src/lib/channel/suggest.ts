import "server-only";
import { getGeminiKeys } from "../config";
import { sql, withAccount } from "../db";
import { geminiGenerate, responseJson } from "../gemini";
import { utcToZoned } from "../time";
import { getCatalog } from "../topics";
import { Status, type AudienceInsights } from "../types";
import { parseContext, readProfile, recentSuggestionTopics, replaceSuggestions } from "./store";

/** Mavzu tavsiyalari: auditoriya tahlili asosida 5 ta yangi inglizcha mavzu. */
const COUNT = 5;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    ideas: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          topic: { type: "STRING", description: "video topic in English, max 90 characters" },
          notes: { type: "STRING", description: "what the video should cover and its angle, in English, 1-3 sentences" },
          hook: { type: "STRING", description: "the opening question the video starts with, spoken word for word in the first seconds: in English, one short question (max 20 words) ending with ?" },
          reason: { type: "STRING", description: "why this fits the channel and its audience, in Uzbek (Latin script), one sentence" },
        },
        required: ["topic", "notes", "hook", "reason"],
      },
    },
  },
  required: ["ideas"],
};

/** Hisob vaqt zonasidagi bugungi sana (YYYY-MM-DD). Hisob konteksti ichida. */
export async function todayLocal(): Promise<string> {
  return utcToZoned(new Date(), (await getCatalog()).youtube.timeZone).date;
}

/**
 * 5 ta g'oya - auditoriya tahlili asosida (faqat foydalanuvchi auditoriyani o'rganganda chaqiriladi, avtomatik emas).
 * Ko'rib chiqilmagan eski g'oyalar yangilari bilan almashtiriladi. Natija: yozildimi.
 */
export async function generateSuggestions(accountId: string, opts: { guest?: boolean; channelId: string; audience: AudienceInsights }): Promise<boolean> {
  const ch = opts.channelId;
  const prep = await withAccount(accountId, async () => {
    const keys = await getGeminiKeys();
    if (!keys.keys.length) return null;
    const queued = await sql()`SELECT topic FROM ytauto.jobs WHERE channel_id = ${ch} AND status <> ${Status.Cancelled} ORDER BY id DESC LIMIT 40`;
    return { date: await todayLocal(), ctx: parseContext(await readProfile(ch)), keys, queued: queued.map((r) => r.topic as string), recent: await recentSuggestionTopics(ch) };
  }, { guest: opts.guest });
  if (!prep) return false;

  const a = opts.audience, ctx = prep.ctx;
  const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  const prompt =
    `Suggest ${COUNT} new video ideas for the YouTube channel${ctx ? ` "${ctx.channel.title}"` : ""} based on what its audience demonstrably likes and comments on.\n\n` +
    `Audience analysis (from the channel's own likes, comments and views):\n` +
    `Audience: ${a.audience}\nConclusions:\n${bullets(a.conclusions)}\n` +
    `What the audience wants next:\n${bullets(a.wants)}\n` +
    (a.avoid.length ? `What the audience reacts to poorly:\n${bullets(a.avoid)}\n` : "") +
    `Winning topic areas: ${a.winningTopics.join("; ")}\n` +
    `Most liked / commented videos:\n${bullets(a.topVideos.map((v) => `${v.title} (${v.views} views, ${v.likes} likes, ${v.comments} comments; title formula: ${v.titleFormula}; viewers say: ${v.commentThemes.join("; ")})`))}\n` +
    (ctx ? `Channel niche: ${ctx.niche}\nTone: ${ctx.tone}\n` : "") + `\n` +
    `Do NOT repeat or closely paraphrase any of these (already published, queued, suggested or rejected):\n` +
    bullets([...a.topVideos.map((v) => v.title), ...a.ideas.map((i) => i.topic), ...(ctx?.recentTitles ?? []), ...prep.queued, ...prep.recent.dismissed, ...prep.recent.accepted].slice(0, 100)) +
    `\n\nEvery idea must clearly follow one of the audience requirements above. Ideas must be specific and realistic to explain with narration and 2D motion graphics. ` +
    `Topic, notes and hook in English; reason in Uzbek (which audience requirement it meets).\n` +
    `Each video opens with its hook: a short, curiosity-sparking question the viewer wants answered, spoken word for word in the first seconds.`;
  const { data } = await geminiGenerate(
    { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.9, responseMimeType: "application/json", responseSchema: SCHEMA, thinkingConfig: { thinkingBudget: 1024 } } },
    { keys: prep.keys, timeoutMs: 90_000 },
  );
  const ideas = (responseJson<{ ideas?: { topic?: string; notes?: string; hook?: string; reason?: string }[] }>(data).ideas ?? [])
    .map((i) => ({ topic: (i.topic ?? "").trim(), notes: (i.notes ?? "").trim(), hook: (i.hook ?? "").replace(/\s+/g, " ").trim(), reason: (i.reason ?? "").trim() }))
    .filter((i) => i.topic)
    .slice(0, COUNT);
  return withAccount(accountId, () => replaceSuggestions(ch, prep.date, ideas), { guest: opts.guest });
}
