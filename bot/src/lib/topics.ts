import "server-only";
import { isGuest, sql, wakeAgents } from "./db";
import { queueForAll } from "./commands";
import { GEMINI_REQUIRED, geminiReady, getConfig } from "./config";
import { templateCatalog } from "./library";
import { assetScope } from "./channel-assets";
import { assetAllowed } from "./assets-shared";
import { pendingTemplates } from "./templates";
import { checkTopicMusic, musicCatalog, setTopicMusic, topicMusicMap } from "./music";
import { attachAudio } from "./audio";
import { attachCover } from "./cover";
import { listOverlays, overlayIdOf, overlayJsonFor } from "./overlays";
import { removeObjects } from "./storage";
import { readBlocks } from "./channel/store";
import { activeChannelId, customThumbnails } from "./youtube";
import { checkHook, manualLengthProblem } from "./video-rules";
import { cleanTags, joinTags, splitTags } from "./tags";
import { demoApply, demoCatalog, demoPrompts, demoTopics, isDemo } from "./demo";
import { addDays, parseLocal, utcToZoned, zonedToUtc } from "./time";
import { Status, type Action, type ActionResult, type Catalog, type NewTopic, type PromptKey, type Prompts, type Topic } from "./types";

/** Qo'shimcha (mehmon) tokenda «Hozir chiqarish» yo'q. */
export const GUEST_NO_PUBLISH_NOW =
  "Qo'shimcha tokenda «Hozir chiqarish» yo'q: video token bergan hisob kompyuterida ish vaqtida tayyorlanadi va chiqish vaqtida YouTube'ga chiqadi.";

/** Shablon va format: berilmasa bot sozlamasidagi (yoki katalogdagi) standart; berilsa katalogda borligi tekshiriladi. */
type PickCtx = { cfg: Awaited<ReturnType<typeof getConfig>>; channelVoice: string };

/** Shablon/ovoz tanlovi uchun kerakli sozlamalar - bir so'rovda bir marta (40 ta mavzu bo'lsa ham). */
export async function pickContext(cat: Catalog): Promise<PickCtx> {
  const [cfg, channelVoice] = await Promise.all([getConfig(), isDemo() ? Promise.resolve("") : channelVoiceProfile(cat)]);
  return { cfg, channelVoice };
}

/** keep - mavzuning hozirgi shablon/ovozi: o'zgartirilmasa (boshqa kanalga biriktirilgan bo'lsa ham) tahrirda qoladi. */
export async function pickTemplateFormat(cat: Catalog, template?: string, format?: number, voice?: string, ctx?: PickCtx, keep?: { template: string; voice: string }): Promise<{ template: string; format: number; voice: string } | { error: string }> {
  const { cfg, channelVoice } = ctx ?? (await pickContext(cat));
  const ok = (kind: "template" | "voice", n: string) => !n || n === keep?.[kind] || assetAllowed(cat.assets, kind, n);
  const tpl = template !== undefined ? template : cfg.defaults.template || cat.defaults.template;
  const fmt = format !== undefined ? format : cfg.defaults.format ?? cat.defaults.format;
  // Ovoz: aniq berilgan → kanal (yoki umumiy) standarti → kanal tahlili tavsiyasi (kanal ovoziga mos) → katalog standarti.
  // Hammasi faqat shu kanalga biriktirilgan yoki umumiy ovozlardan.
  const vc = voice !== undefined && voice !== "" ? voice
    : [cfg.defaults.voiceProfile, channelVoice, cat.defaults.voiceProfile, cat.voiceProfiles[0]].find((v) => v && ok("voice", v)) || "";
  const other = (kind: "template" | "voice", n: string) => {
    const ch = cat.assets?.channels.find((c) => c.id === (kind === "template" ? cat.assets!.templates : cat.assets!.voices)[n]);
    return `${kind === "template" ? "Shablon" : "Ovoz profili"} "${n}" boshqa kanalga («${ch?.title ?? "?"}») biriktirilgan — shu kanalnikini yoki umumiysini tanlang.`;
  };
  if (!ok("template", tpl)) return { error: other("template", tpl) };
  if (!ok("voice", vc)) return { error: other("voice", vc) };
  if (![0, 1, 2].includes(fmt)) return { error: "Format noto'g'ri (0 = 16:9, 1 = Shorts 9:16, 2 = 1:1)." };
  if (tpl && cat.pendingTemplates.some((p) => p.name === tpl))
    return { error: `"${tpl}" shabloni hali serverga yuklanmoqda: kompyuterga tushib o'rnatilgach tanlash mumkin bo'ladi.` };
  if (tpl && cat.known && cat.templates.length > 0 && !cat.templates.some((t) => t.name === tpl)) return { error: `Shablon topilmadi: "${tpl}".` };
  // Bot ro'yxatidagi profil (masalan yangi «Mening ovozim») kompyuter katalogi yangilanmaguncha ham tanlanadi.
  if (vc && cat.known && cat.voiceProfiles.length > 0 && !cat.voiceProfiles.includes(vc) && !cfg.voice.profiles.some((p) => p.name === vc))
    return { error: `Ovoz profili topilmadi: "${vc}".` };
  return { template: tpl, format: fmt, voice: vc };
}

/** Kanal kontekstidagi tavsiya etilgan ovoz profili (kontekst yoqilgan va profil katalogda bor bo'lsa). */
async function channelVoiceProfile(cat: Catalog): Promise<string> {
  try {
    const b = await readBlocks();
    const v = b?.enabled ? b.voiceProfile : "";
    return v && (!cat.known || cat.voiceProfiles.includes(v)) ? v : "";
  } catch { return ""; }
}

const MAX_TOPICS_PER_REQUEST = 5;
/** Claude Code (MCP) bir chaqiruvda ko'proq mavzu qo'sha oladi: har birining hamma qismlarini Claude o'zi beradi. */
export const MCP_MAX_TOPICS = 40;
const GAP_DAYS = 2; // desktop ilovadagi PublishDateSuggester bilan bir xil
const MIN_LEAD_MS = 30 * 60 * 1000;

/** Video hali tayyorlanmagan holatlar: shu holatlarda mavzuni tahrirlash/o'chirish mumkin. */
const EDITABLE = [Status.Queued, Status.Failed, Status.NeedsAttention];
const DELETABLE = [Status.Queued, Status.Failed, Status.NeedsAttention, Status.Cancelled];
const FINAL = [Status.Published, Status.Cancelled];

export const PROMPT_KEYS: Record<PromptKey, string> = { script: "prompt.script", montage: "prompt.montage" };

type Row = {
  id: number; topic: string; notes: string; title: string | null; status: number; publish_at_utc: Date;
  youtube_video_id: string | null; video_archive_path: string | null; publish_now: boolean; upload_requested: boolean; claimed_by: string | null;
  cancel_requested: boolean; last_error_message: string | null; attention_reason: string | null;
  template_name: string; format: number; voice_profile: string; hook: string | null;
  manual_script: string | null; manual_title: string | null; manual_audio_path: string | null; manual_audio_url: string | null;
  manual_cover_path: string | null; manual_cover_url: string | null; manual_tags: string | null; gemini_tags: boolean; overlay_json: string | null;
};

const cols = () => sql()`id::int AS id, topic, notes, title, status, publish_at_utc, youtube_video_id, video_archive_path, publish_now, upload_requested, claimed_by, cancel_requested, last_error_message, attention_reason, template_name, format, voice_profile, manual_script, manual_title, manual_audio_path, manual_audio_url, hook, manual_cover_path, manual_cover_url, manual_tags, gemini_tags, overlay_json`;

const TITLE_MAX = 100;
const SCRIPT_MAX = 30000;

/** Subtitr va title faqat birga; tayyor audio bo'lsa ikkalasi majburiy (worker ham shu qoidani kutadi). */
function checkManual(script: string, title: string, hasAudio: boolean): string | null {
  if (!script && !title) return hasAudio ? "Tayyor audio bilan subtitr matni va title majburiy." : null;
  if (!script || !title) return "Subtitr matni va title birga kiritilishi kerak (yoki ikkalasi ham bo'sh — Gemini yozadi).";
  if (title.length > TITLE_MAX) return `Title juda uzun (${title.length} > ${TITLE_MAX} belgi).`;
  if (/[<>]/.test(title)) return "Title ichida < yoki > bo'lmasligi kerak (YouTube rad etadi).";
  if (script.length > SCRIPT_MAX) return `Subtitr matni juda uzun (${SCRIPT_MAX} belgigacha).`;
  return null;
}

/** YouTube'ga yuklangan, chiqqan yoki bekor qilingan vazifalarning tayyor ovozi Storage'dan o'chiriladi (bepul tarif joyi). */
async function cleanupAudio() {
  const rows = await sql()`SELECT id::int AS id, manual_audio_path AS path FROM ytauto.jobs WHERE manual_audio_path IS NOT NULL
                           AND (youtube_video_id IS NOT NULL OR status IN ${sql()([Status.Published, Status.Cancelled])}) LIMIT 50`;
  if (!rows.length) return;
  if (await removeObjects(rows.map((r) => r.path as string)))
    await sql()`UPDATE ytauto.jobs SET manual_audio_path = NULL WHERE id IN ${sql()(rows.map((r) => r.id as number))}`;
}

/** YouTube'ga yuklangan yoki bekor qilingan vazifalarning muqova rasmi Storage'dan o'chiriladi (kompyuter allaqachon olgan). */
async function cleanupCovers() {
  const rows = await sql()`SELECT id::int AS id, manual_cover_path AS path FROM ytauto.jobs WHERE manual_cover_path IS NOT NULL
                           AND (youtube_video_id IS NOT NULL OR status IN ${sql()([Status.Published, Status.Cancelled])}) LIMIT 50`;
  if (!rows.length) return;
  if (await removeObjects(rows.map((r) => r.path as string)))
    await sql()`UPDATE ytauto.jobs SET manual_cover_path = NULL WHERE id IN ${sql()(rows.map((r) => r.id as number))}`;
}

/** Tayyor (arxivlangan), YouTube'ga hali yuklanmagan video: kompyuter uni qayta tayyorlamasdan yuklaydi. */
function readyNotUploaded(r: Pick<Row, "claimed_by" | "youtube_video_id" | "video_archive_path" | "cancel_requested" | "status">) {
  return !r.claimed_by && !r.youtube_video_id && !!r.video_archive_path && !r.cancel_requested && !(FINAL as readonly number[]).includes(r.status);
}

function notMade(r: Pick<Row, "claimed_by" | "youtube_video_id" | "video_archive_path">) {
  return !r.claimed_by && !r.youtube_video_id && !r.video_archive_path;
}

function toTopic(r: Row, tz: string): Topic {
  const made = !notMade(r);
  return {
    id: r.id, topic: r.topic, notes: r.notes, title: r.title, status: r.status, music: "", tags: splitTags(r.manual_tags), geminiTags: !r.manual_tags && r.gemini_tags,
    publishAt: r.publish_at_utc.toISOString(), publishLocal: utcToZoned(r.publish_at_utc, tz),
    youtubeUrl: r.youtube_video_id ? `https://youtu.be/${r.youtube_video_id}` : null,
    publishNow: r.publish_now, claimed: !!r.claimed_by,
    error: r.status === Status.NeedsAttention ? r.attention_reason ?? r.last_error_message : r.status === Status.Failed ? r.last_error_message : null,
    editable: !made && (EDITABLE as readonly number[]).includes(r.status),
    deletable: !made && (DELETABLE as readonly number[]).includes(r.status),
    canPublishNow: !isGuest() && !r.publish_now && !r.cancel_requested && !(FINAL as readonly number[]).includes(r.status),
    canUploadReady: !r.upload_requested && !r.publish_now && readyNotUploaded(r),
    uploadRequested: r.upload_requested && !r.youtube_video_id,
    template: r.template_name, format: r.format, voice: r.voice_profile,
    manualScript: r.manual_script, manualTitle: r.manual_title, hasAudio: !!r.manual_audio_url, hook: r.hook, hasVideo: !!r.video_archive_path, coverUrl: r.manual_cover_url, overlay: overlayIdOf(r.overlay_json),
    canRetry: !r.claimed_by && (r.status === Status.Failed || r.status === Status.NeedsAttention),
    canCancel: !(FINAL as readonly number[]).includes(r.status),
    canReschedule: made && !r.claimed_by && !r.cancel_requested && !(FINAL as readonly number[]).includes(r.status),
    canForceUpload: r.status === Status.NeedsAttention && !r.youtube_video_id && !!r.video_archive_path && !r.claimed_by,
  };
}

// ------------------------------------------------------------------ katalog (desktop ilova yuboradi)
type CatalogJson = {
  voice_profiles?: string[];
  templates?: { name: string; kind: string }[];
  defaults?: { voice_profile?: string; template?: string; format?: number };
  youtube?: { publish_time?: string; time_zone?: string };
};

/**
 * Mavzu yaratish katalogi so'rov kanali bo'yicha (bot - faol kanal, kanal MCP'si - bog'langan kanal): shablon va ovozlardan faqat shu
 * kanalga biriktirilgan va umumiylari; standartlar - shu kanalniki. Bot oynasi va MCP get_topic_options/add_topics shu katalogni ishlatadi.
 */
export async function getCatalog(): Promise<Catalog> {
  const cat = await rawCatalog();
  const [sc, cfg, ov] = await Promise.all([assetScope([...cat.templates.map((t) => t.name), ...cat.pendingTemplates.map((p) => p.name)]), getConfig(),
    listOverlays().catch(() => ({ items: [] }))]);
  const overlays = ov.items;
  if (!sc.channel) return { ...cat, overlays, assets: { channel: "", channels: sc.channels, templates: sc.templates, voices: sc.voices } };
  const templates = cat.templates.filter((t) => sc.allowed("template", t.name));
  const voiceProfiles = cat.voiceProfiles.filter((v) => sc.allowed("voice", v));
  // Standart: kanal (yoki umumiy) sozlamasi → kompyuter katalogi standarti, faqat shu kanalda ruxsat bo'lsa.
  const template = cfg.defaults.template || (sc.allowed("template", cat.defaults.template) ? cat.defaults.template : "");
  const voice = cfg.defaults.voiceProfile || (sc.allowed("voice", cat.defaults.voiceProfile) ? cat.defaults.voiceProfile : "");
  return {
    ...cat, templates, voiceProfiles, overlays,
    pendingTemplates: cat.pendingTemplates.filter((p) => sc.allowed("template", p.name)),
    defaults: { ...cat.defaults, template, voiceProfile: voice },
    assets: { channel: sc.channel, channels: sc.channels, templates: sc.templates, voices: sc.voices },
  };
}

async function rawCatalog(): Promise<Catalog> {
  // Kompyuterga hali tushmagan yuklashlar (bir kompyuterda o'rnatilgan bo'lsa, u allaqachon tanlanadi).
  const pendingOf = async (templates: { name: string }[]) =>
    (await pendingTemplates()).filter((p) => !templates.some((t) => t.name === p.name));
  if (isDemo()) return { ...demoCatalog, pendingTemplates: await pendingOf(demoCatalog.templates), music: await musicCatalog() };
  // Mustaqil o'qishlar birga (pipelining) - ketma-ket 4 ta borib-kelish o'rniga ~1 ta.
  const [[row], lib, pending, music] = await Promise.all([
    sql()`SELECT value FROM ytauto.shared_settings WHERE key = 'bot.catalog'`,
    templateCatalog(),
    pendingTemplates(),
    musicCatalog(),
  ]);
  const c = row ? (JSON.parse(row.value as string) as CatalogJson) : null;
  const templates = lib ?? c?.templates ?? [];
  return {
    voiceProfiles: c?.voice_profiles ?? [],
    templates,
    pendingTemplates: pending.filter((p) => !templates.some((t) => t.name === p.name)),
    music,
    defaults: { voiceProfile: c?.defaults?.voice_profile ?? "", template: c?.defaults?.template ?? "", format: c?.defaults?.format ?? 0 },
    youtube: { publishTime: c?.youtube?.publish_time ?? "18:00", timeZone: c?.youtube?.time_zone ?? "Asia/Tashkent" },
    known: !!c,
  };
}

export async function listTopics(tz: string): Promise<Topic[]> {
  if (isDemo()) { const m = await topicMusicMap(); return demoTopics().map((t) => ({ ...t, music: m[String(t.id)] ?? "" })); }
  // Mustaqil qismlar birga (pipelining): musiqa tanlovi, faol kanal va eski fayllarni tozalash.
  const [music, ch] = await Promise.all([
    topicMusicMap(),
    activeChannelId(),
    cleanupAudio().catch((e) => console.warn("[audio] tozalash:", e instanceof Error ? e.message : e)),
    cleanupCovers().catch((e) => console.warn("[cover] tozalash:", e instanceof Error ? e.message : e)),
  ]);
  const withMusic = (t: Topic): Topic => ({ ...t, music: music[String(t.id)] ?? "" });
  // Faol kanal (va kanal tanlanmagan) vazifalari: chiqmaganlar hammasi + oxirgi 30 ta chiqqan.
  const rows = await sql()<Row[]>`
    (SELECT ${cols()} FROM ytauto.jobs WHERE channel_id IN (${ch}, '') AND status <> ${Status.Published} ORDER BY publish_at_utc, id LIMIT 300)
    UNION ALL
    (SELECT ${cols()} FROM ytauto.jobs WHERE channel_id IN (${ch}, '') AND status = ${Status.Published} ORDER BY publish_at_utc DESC LIMIT 30)`;
  return rows.map((r) => withMusic(toTopic(r, tz)));
}

async function getRow(id: number): Promise<Row | undefined> {
  const [r] = await sql()<Row[]>`SELECT ${cols()} FROM ytauto.jobs WHERE id = ${id}`;
  return r;
}

// ------------------------------------------------------------------ chiqish sanasi
async function suggestDates(count: number, cat: Catalog, ch: string): Promise<Date[]> {
  const tz = cat.youtube.timeZone;
  // Har kanalning o'z jadvali: oraliq shu kanaldagi oxirgi videodan hisoblanadi.
  const [row] = await sql()`SELECT max(publish_at_utc) AS last FROM ytauto.jobs WHERE channel_id IN (${ch}, '') AND status <> ${Status.Cancelled}`;
  const today = utcToZoned(new Date(), tz).date;
  let date = row?.last ? addDays(utcToZoned(row.last as Date, tz).date, GAP_DAYS) : today;
  if (date < today) date = today;
  const out: Date[] = [];
  for (let i = 0; i < count; i++) {
    let at = zonedToUtc(date, cat.youtube.publishTime, tz);
    while (at.getTime() <= Date.now() + MIN_LEAD_MS) { date = addDays(date, 1); at = zonedToUtc(date, cat.youtube.publishTime, tz); }
    out.push(at);
    date = addDays(date, GAP_DAYS);
  }
  return out;
}

function parsePublishAt(s: string | undefined, tz: string): Date | null | "invalid" {
  if (!s) return null;
  const p = parseLocal(s);
  if (!p) return "invalid";
  return zonedToUtc(p.date, p.time, tz);
}

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+\n/g, "\n").trim();

// ------------------------------------------------------------------ amallar
export async function applyAction(a: Action, opts: { maxTopics?: number } = {}): Promise<ActionResult> {
  if (isDemo()) {
    if (a.type === "update_prompt") { const p = await previewPrompt(a); if ("error" in p) return { ok: false, message: p.error }; }
    if (a.type === "update_topic" && a.music !== undefined) {
      const bad = await checkTopicMusic([a.music]);
      if (bad) return { ok: false, message: bad };
      const r = demoApply(a);
      if (r.ok) await setTopicMusic([{ id: a.id, music: a.music }]);
      return r;
    }
    return demoApply(a);
  }
  // Katalog (shablon/ovoz/vaqt zonasi) faqat yaratish, o'zgartirish va vaqtni ko'chirishda kerak - o'chirish, bekor qilish,
  // hozir chiqarish va h.k. uni yuklamaydi.
  const cat = a.type === "create_topics" || a.type === "update_topic" || a.type === "reschedule" ? await getCatalog() : (null as unknown as Catalog);
  const tz = cat?.youtube.timeZone ?? "";
  switch (a.type) {
    case "create_topics": {
      if (!(await geminiReady())) return { ok: false, message: GEMINI_REQUIRED };
      // Qo'lda matn berilib mavzu bo'sh qolsa, title mavzu nomi bo'ladi.
      const items = (a.topics ?? []).map((t) => {
        const script = clean(t.script), title = clean(t.title).replace(/\s+/g, " ");
        return { ...t, script, title, topic: clean(t.topic) || title, notes: clean(t.notes), audioPath: t.audioPath?.trim() || undefined, coverPath: t.coverPath?.trim() || undefined };
      }).filter((t) => t.topic);
      if (items.length === 0) return { ok: false, message: "Mavzu kiritilmagan." };
      const maxTopics = opts.maxTopics ?? MAX_TOPICS_PER_REQUEST;
      if (items.length > maxTopics) return { ok: false, message: `Bir vaqtda eng ko'pi ${maxTopics} ta mavzu qo'shiladi.` };
      // Mustaqil tekshiruvlar birga (pipelining). Mavzu hozirgi faol kanalga bog'lanadi: keyin kanal almashtirilsa ham video shu kanalga yuklanadi.
      const [badMusic, channelId, pickCtx] = await Promise.all([
        checkTopicMusic(items.map((t) => (t as NewTopic).music)), activeChannelId(), pickContext(cat),
      ]);
      if (badMusic) return { ok: false, message: badMusic };
      const auto = await suggestDates(items.length, cat, channelId);
      const rows = [];
      for (let i = 0; i < items.length; i++) {
        const t = items[i] as NewTopic;
        const given = parsePublishAt(t.publishAt, tz);
        if (given === "invalid") return { ok: false, message: `Sana formati noto'g'ri: ${t.publishAt} (YYYY-MM-DD HH:mm).` };
        const at = given ?? auto[i];
        if (at.getTime() <= Date.now() + MIN_LEAD_MS) return { ok: false, message: `"${t.topic}": chiqish vaqti kamida 30 daqiqa kelajakda bo'lsin.` };
        const tf = await pickTemplateFormat(cat, t.template, t.format, t.voice, pickCtx);
        if ("error" in tf) return { ok: false, message: tf.error };
        const manualErr = checkManual(items[i].script, items[i].title, !!items[i].audioPath);
        if (manualErr) return { ok: false, message: `"${t.topic}": ${manualErr}` };
        // Gemini yozadigan mavzu: boshlang'ich savolni Gemini video matniga qarab o'zi yozadi; berilgan bo'lsa (AI yordamchi) - tekshiriladi.
        // O'z matni bo'lsa - matn formatga sig'ishi kerak.
        let hook: string | null = null;
        if (!items[i].script) {
          if (t.hook?.trim()) {
            const h = checkHook(t.hook);
            if ("error" in h) return { ok: false, message: `"${t.topic}": ${h.error}` };
            hook = h.hook;
          }
        } else if (!items[i].audioPath) {
          const lp = manualLengthProblem(items[i].script, tf.format);
          if (lp) return { ok: false, message: `"${t.topic}": ${lp}` };
        }
        let overlayJson: string | null;
        try { overlayJson = await overlayJsonFor(t.overlay); } catch (e) { return { ok: false, message: `"${t.topic}": ${e instanceof Error ? e.message : e}` }; }
        const now = new Date();
        rows.push({
          topic: t.topic.slice(0, 500), notes: (t.notes ?? "").slice(0, 4000),
          language: "en", // video, subtitr va title har doim ingliz tilida
          target_duration_sec: 0, format: tf.format, template_name: tf.template, voice_profile: tf.voice,
          publish_at_utc: at, status: Status.Queued, created_at_utc: now, updated_at_utc: now, channel_id: channelId,
          manual_script: items[i].script || null, manual_title: items[i].title || null,
          manual_audio_path: items[i].audioPath ?? null, manual_audio_url: null as string | null, hook,
          manual_cover_path: items[i].coverPath ?? null, manual_cover_url: null as string | null,
          manual_tags: cleanTags(t.tags).length ? joinTags(cleanTags(t.tags)) : null,
          gemini_tags: !cleanTags(t.tags).length && !!t.geminiTags,
          overlay_json: overlayJson,
        });
      }
      // Hamma tekshiruv o'tgach: yuklangan audio joyida ekani tekshiriladi va kompyuter uchun havola yoziladi.
      for (const r of rows) if (r.manual_audio_path) r.manual_audio_url = await attachAudio(r.manual_audio_path);
      // Muqova: faqat telefon bilan tasdiqlangan kanalda (aks holda YouTube qabul qilmaydi).
      if (rows.some((r) => r.manual_cover_path) && !(await customThumbnails()))
        return { ok: false, message: "Kanal telefon raqami bilan tasdiqlanmagan — muqova qo'shib bo'lmaydi (youtube.com/verify)." };
      for (const r of rows) if (r.manual_cover_path) r.manual_cover_url = await attachCover(r.manual_cover_path);
      const ids = await sql()`INSERT INTO ytauto.jobs ${sql()(rows)} RETURNING id::int AS id`;
      // Fon musiqasi tanlovi (INSERT tartibi saqlanadi) - shu tranzaksiyada.
      await setTopicMusic(ids.map((r, i) => ({ id: r.id as number, music: (items[i] as NewTopic).music || undefined })));
      const manual = rows.filter((r) => r.manual_script).length, audio = rows.filter((r) => r.manual_audio_url).length;
      const note = manual ? ` ${manual} tasida matn qo'lda — Gemini ishlatilmaydi${audio ? `, ${audio} tasida tayyor audio — VoiceStudio ishlatilmaydi` : ""}.` : "";
      return { ok: true, message: `${ids.length} ta mavzu qo'shildi (#${ids.map((r) => r.id).join(", #")}).${note}` };
    }
    case "update_topic": {
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if (!notMade(r) || !(EDITABLE as readonly number[]).includes(r.status))
        return { ok: false, message: `#${a.id}: video allaqachon tayyorlangan yoki tayyorlanmoqda — o'zgartirib bo'lmaydi.` };
      const topic = a.topic !== undefined ? clean(a.topic) : r.topic;
      const notes = a.notes !== undefined ? clean(a.notes) : r.notes;
      if (!topic) return { ok: false, message: "Mavzu bo'sh bo'lmasligi kerak." };
      const script = a.script !== undefined ? clean(a.script) : r.manual_script ?? "";
      const title = a.title !== undefined ? clean(a.title).replace(/\s+/g, " ") : r.manual_title ?? "";
      const manualErr = checkManual(script, title, !!r.manual_audio_url);
      if (manualErr) return { ok: false, message: `#${a.id}: ${manualErr}` };
      const given = parsePublishAt(a.publishAt, tz);
      if (given === "invalid") return { ok: false, message: `Sana formati noto'g'ri: ${a.publishAt}.` };
      const at = given ?? r.publish_at_utc;
      if (given && at.getTime() <= Date.now() + MIN_LEAD_MS) return { ok: false, message: "Chiqish vaqti kamida 30 daqiqa kelajakda bo'lsin." };
      const tf = await pickTemplateFormat(cat, a.template ?? r.template_name, a.format ?? r.format, a.voice ?? r.voice_profile, undefined,
        { template: r.template_name, voice: r.voice_profile });
      if ("error" in tf) return { ok: false, message: tf.error };
      // Hook: Gemini yozadigan mavzuda majburiy (hook'siz qo'shilgan eski mavzu hook berilmaguncha o'zgarishsiz qoladi).
      let hook: string | null = null;
      if (!script) {
        const given = a.hook !== undefined ? a.hook : r.hook;
        if (given !== null && given.trim()) {
          const h = checkHook(given);
          if ("error" in h) return { ok: false, message: `#${a.id}: ${h.error}` };
          hook = h.hook;
        }
      } else if (!r.manual_audio_url) {
        const lp = manualLengthProblem(script, tf.format);
        if (lp) return { ok: false, message: `#${a.id}: ${lp}` };
      }
      // Muqova: "" - olib tashlash, yo'l - yangisi (faqat tasdiqlangan kanalda). Muqova videoning mazmuni emas - navbat qayta boshlanmaydi.
      let coverPath = r.manual_cover_path, coverUrl = r.manual_cover_url;
      if (a.coverPath !== undefined) {
        if (!a.coverPath) { coverPath = null; coverUrl = null; }
        else if (a.coverPath !== r.manual_cover_path) {
          if (!(await customThumbnails())) return { ok: false, message: "Kanal telefon raqami bilan tasdiqlanmagan — muqova qo'shib bo'lmaydi (youtube.com/verify)." };
          coverPath = a.coverPath.trim(); coverUrl = await attachCover(coverPath);
        }
      }
      // Teglar video mazmuni emas (faqat YouTube'ga yuklash) - navbat qayta boshlanmaydi. [] - avtomatikka qaytarish.
      const tags = a.tags !== undefined ? (cleanTags(a.tags).length ? joinTags(cleanTags(a.tags)) : null) : r.manual_tags;
      // «Gemini yozadi»: o'z teglari berilsa o'chadi (ular ustun).
      const geminiTags = !tags && (a.geminiTags !== undefined ? a.geminiTags : r.gemini_tags);
      // Bezak: kompyuter mavzudan to'g'ridan-to'g'ri o'qiydi (snapshot emas) - o'zgarsa navbat qayta boshlanmaydi. "" - bezaksiz.
      let overlayJson = r.overlay_json;
      if (a.overlay !== undefined && a.overlay !== overlayIdOf(r.overlay_json)) {
        try { overlayJson = await overlayJsonFor(a.overlay); } catch (e) { return { ok: false, message: `#${a.id}: ${e instanceof Error ? e.message : e}` }; }
      }
      // Fon musiqasi vazifa snapshot'iga tushadi: o'zgarsa snapshot tozalanadi (shablon o'zgargandek).
      const oldMusic = (await topicMusicMap())[String(a.id)] ?? "";
      const newMusic = a.music !== undefined ? a.music.trim().toLowerCase() : oldMusic;
      if (newMusic !== oldMusic) { const bad = await checkTopicMusic([newMusic]); if (bad) return { ok: false, message: bad }; }
      const contentChanged = newMusic !== oldMusic || topic !== r.topic || notes !== r.notes || tf.template !== r.template_name || tf.format !== r.format || tf.voice !== r.voice_profile
        || script !== (r.manual_script ?? "") || title !== (r.manual_title ?? "") || hook !== r.hook;
      // Mazmun o'zgarsa: desktop ilovadagi kabi snapshot va title tozalanadi, vazifa navbatga qaytadi.
      const n = await sql()`
        UPDATE ytauto.jobs SET topic = ${topic}, notes = ${notes}, language = 'en', template_name = ${tf.template}, format = ${tf.format}, voice_profile = ${tf.voice}, publish_at_utc = ${at}, updated_at_utc = now(),
          manual_script = ${script || null}, manual_title = ${title || null}, hook = ${hook},
          manual_cover_path = ${coverPath}, manual_cover_url = ${coverUrl}, manual_tags = ${tags}, gemini_tags = ${geminiTags}, overlay_json = ${overlayJson},
          settings_snapshot = CASE WHEN ${contentChanged} THEN NULL ELSE settings_snapshot END,
          title = CASE WHEN ${contentChanged} THEN NULL ELSE title END,
          status = CASE WHEN ${contentChanged} OR status = ${Status.NeedsAttention} THEN ${Status.Queued} ELSE status END,
          run_attempts = CASE WHEN ${contentChanged} OR status = ${Status.NeedsAttention} THEN 0 ELSE run_attempts END,
          qa_fix_cycles = CASE WHEN ${contentChanged} THEN 0 ELSE qa_fix_cycles END,
          attention_reason = NULL, next_attempt_at_utc = NULL
        WHERE id = ${a.id} AND claimed_by IS NULL AND youtube_video_id IS NULL AND video_archive_path IS NULL`;
      if (n.count && newMusic !== oldMusic) await setTopicMusic([{ id: a.id, music: newMusic }]);
      return n.count ? { ok: true, message: `#${a.id} yangilandi.` } : { ok: false, message: `#${a.id}: worker shu payt band qildi — keyinroq urinib ko'ring.` };
    }
    case "delete_topic": {
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if (!notMade(r) || !(DELETABLE as readonly number[]).includes(r.status))
        return { ok: false, message: `#${a.id}: video allaqachon tayyorlangan yoki tayyorlanmoqda — o'chirib bo'lmaydi.` };
      const n = await sql()`DELETE FROM ytauto.jobs WHERE id = ${a.id} AND claimed_by IS NULL AND youtube_video_id IS NULL AND video_archive_path IS NULL`;
      if (n.count && r.manual_audio_path) await removeObjects([r.manual_audio_path]).catch(() => false);
      return n.count ? { ok: true, message: `#${a.id} o'chirildi.` } : { ok: false, message: `#${a.id}: o'chirib bo'lmadi (worker band qilgan).` };
    }
    case "publish_now": {
      if (isGuest()) return { ok: false, message: GUEST_NO_PUBLISH_NOW };
      const n = await sql()`
        UPDATE ytauto.jobs SET publish_now = TRUE, next_attempt_at_utc = NULL, updated_at_utc = now()
        WHERE id = ${a.id} AND status NOT IN ${sql()(FINAL as unknown as number[])} AND cancel_requested = FALSE`;
      if (n.count) wakeAgents("publish-now");
      return n.count
        ? { ok: true, message: `#${a.id}: "Hozir chiqarish" yuborildi — kompyuter darhol boshlaydi (yoqiq va internetda bo'lsa).` }
        : { ok: false, message: `#${a.id}: chiqarilgan yoki bekor qilingan — hozir chiqarib bo'lmaydi.` };
    }
    case "cancel_publish_now": {
      await sql()`UPDATE ytauto.jobs SET publish_now = FALSE, updated_at_utc = now() WHERE id = ${a.id}`;
      return { ok: true, message: `#${a.id}: "Hozir chiqarish" bekor qilindi.` };
    }
    case "upload_ready": {
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if (r.youtube_video_id) return { ok: false, message: `#${a.id}: video allaqachon YouTube'da.` };
      if (!r.video_archive_path) return { ok: false, message: `#${a.id}: video hali tayyor emas — tayyor bo'lgach yuklash mumkin.` };
      const n = await sql()`
        UPDATE ytauto.jobs SET upload_requested = TRUE, updated_at_utc = now()
        WHERE id = ${a.id} AND youtube_video_id IS NULL AND video_archive_path IS NOT NULL AND claimed_by IS NULL
          AND cancel_requested = FALSE AND status NOT IN ${sql()(FINAL as unknown as number[])}`;
      if (n.count) wakeAgents("upload");
      return n.count
        ? { ok: true, message: `#${a.id}: "YouTube'ga yuklash" yuborildi — video qayta tayyorlanmaydi, kompyuter darhol yuklaydi.` }
        : { ok: false, message: `#${a.id}: kompyuter shu payt band — keyinroq urinib ko'ring.` };
    }
    case "cancel_upload_ready": {
      await sql()`UPDATE ytauto.jobs SET upload_requested = FALSE, updated_at_utc = now() WHERE id = ${a.id}`;
      return { ok: true, message: `#${a.id}: "YouTube'ga yuklash" bekor qilindi.` };
    }
    case "update_prompt": {
      const res = await previewPrompt(a);
      if ("error" in res) return { ok: false, message: res.error };
      await sql()`
        INSERT INTO ytauto.shared_settings(key, value, updated_at_utc) VALUES (${PROMPT_KEYS[a.key]}, ${res.text}, now())
        ON CONFLICT (account_id, key) DO UPDATE SET value = excluded.value, updated_at_utc = excluded.updated_at_utc`;
      return { ok: true, message: `${a.key === "script" ? "Ssenariy (Gemini)" : "Montaj (Claude)"} prompti yangilandi — keyingi yangi vazifalardan boshlab ishlaydi.` };
    }
    case "retry":
    case "retry_settings": {
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if (r.claimed_by) return { ok: false, message: `#${a.id}: worker hozir shu vazifa ustida ishlamoqda.` };
      if (r.status !== Status.Failed && r.status !== Status.NeedsAttention) return { ok: false, message: `#${a.id}: faqat xato yoki "e'tibor kerak" holatidagi vazifani qayta urinish mumkin.` };
      const fresh = a.type === "retry_settings"; // joriy sozlama/promptlar bilan qayta snapshot
      const n = await sql()`
        UPDATE ytauto.jobs SET status = ${Status.Queued}, cancel_requested = FALSE, next_attempt_at_utc = NULL, attention_reason = NULL, run_attempts = 0,
          settings_snapshot = CASE WHEN ${fresh} THEN NULL ELSE settings_snapshot END, updated_at_utc = now()
        WHERE id = ${a.id} AND claimed_by IS NULL`;
      return n.count
        ? { ok: true, message: `#${a.id}: navbatga qaytarildi${fresh ? " (joriy sozlamalar bilan)" : ""} — tayyor bosqichlar saqlanadi, keyingi ishga tushishda davom etadi.` }
        : { ok: false, message: `#${a.id}: worker shu payt band qildi.` };
    }
    case "cancel": {
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if ((FINAL as readonly number[]).includes(r.status)) return { ok: false, message: `#${a.id}: allaqachon chiqarilgan yoki bekor qilingan.` };
      const n = await sql()`UPDATE ytauto.jobs SET status = ${Status.Cancelled}, cancel_requested = TRUE, updated_at_utc = now()
                            WHERE id = ${a.id} AND claimed_by IS NULL AND status <> ${Status.Published}`;
      if (n.count) return { ok: true, message: `#${a.id}: bekor qilindi (YouTube'ga yuklangan video o'chirilmaydi).` };
      await sql()`UPDATE ytauto.jobs SET cancel_requested = TRUE, updated_at_utc = now() WHERE id = ${a.id}`;
      return { ok: true, message: `#${a.id}: worker ishlamoqda — bekor qilish so'rovi yuborildi (u o'zi ochgan jarayonlarni yopib to'xtaydi).` };
    }
    case "reschedule": {
      const at = parsePublishAt(a.publishAt, tz);
      if (at === "invalid" || at === null) return { ok: false, message: "Sana formati noto'g'ri (YYYY-MM-DD HH:mm)." };
      if (at.getTime() <= Date.now() + MIN_LEAD_MS) return { ok: false, message: "Yangi vaqt kamida 30 daqiqa kelajakda bo'lsin." };
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if (r.claimed_by) return { ok: false, message: `#${a.id}: worker hozir shu vazifa ustida ishlamoqda; keyinroq o'zgartiring.` };
      if ((FINAL as readonly number[]).includes(r.status)) return { ok: false, message: `#${a.id}: chiqarilgan yoki bekor qilingan.` };
      const n = await sql()`
        UPDATE ytauto.jobs SET publish_at_utc = ${at}, next_attempt_at_utc = NULL, updated_at_utc = now(),
          status = CASE WHEN status = ${Status.NeedsAttention} THEN ${Status.Queued} ELSE status END,
          run_attempts = CASE WHEN status = ${Status.NeedsAttention} THEN 0 ELSE run_attempts END,
          attention_reason = CASE WHEN status = ${Status.NeedsAttention} THEN NULL ELSE attention_reason END
        WHERE id = ${a.id} AND claimed_by IS NULL`;
      return n.count
        ? { ok: true, message: `#${a.id}: yangi chiqish vaqti saqlandi.${r.status === Status.NeedsAttention ? " Vazifa navbatga qaytdi (arxivdagi video yuklanadi, qayta yaratilmaydi)." : ""}` }
        : { ok: false, message: `#${a.id}: worker shu payt band qildi.` };
    }
    case "force_new_upload": {
      const r = await getRow(a.id);
      if (!r) return { ok: false, message: `#${a.id} topilmadi.` };
      if (r.claimed_by) return { ok: false, message: `#${a.id}: worker hozir shu vazifa ustida ishlamoqda.` };
      if (r.youtube_video_id) return { ok: false, message: `#${a.id}: video allaqachon YouTube'da — yangi upload kerak emas.` };
      await sql()`UPDATE ytauto.job_stages SET state = 0, outputs_json = NULL WHERE job_id = ${a.id} AND stage = 8`; // 8 = Upload bosqichi
      await sql()`UPDATE ytauto.jobs SET status = ${Status.Queued}, cancel_requested = FALSE, next_attempt_at_utc = NULL, attention_reason = NULL, run_attempts = 0, updated_at_utc = now()
                  WHERE id = ${a.id} AND claimed_by IS NULL`;
      await queueForAll("clear_upload_session", String(a.id)); // eski upload sessiyasi (lokal sir) kompyuterda tozalanadi
      return { ok: true, message: `#${a.id}: upload sessiyasi tozalanadi — keyingi ishga tushishda yangi upload boshlanadi.` };
    }
    default:
      return { ok: false, message: "Noma'lum amal." };
  }
}

export async function getPrompts(): Promise<Prompts> {
  if (isDemo()) return demoPrompts();
  const rows = await sql()`SELECT key, value FROM ytauto.shared_settings WHERE key IN ${sql()(Object.values(PROMPT_KEYS))}`;
  const by = new Map(rows.map((r) => [r.key as string, r.value as string]));
  return { script: by.get(PROMPT_KEYS.script) ?? "", montage: by.get(PROMPT_KEYS.montage) ?? "" };
}

/** Prompt o'zgarishini qo'llamasdan hisoblaydi (AI taklifini ko'rsatish va tekshirish uchun). */
export async function previewPrompt(a: Extract<Action, { type: "update_prompt" }>): Promise<{ text: string; before: string } | { error: string }> {
  if (!(a.key in PROMPT_KEYS)) return { error: "Noma'lum prompt." };
  const before = (await getPrompts())[a.key];
  let text = before;
  if (a.reset) {
    // Standart prompt desktop ilovadan keladi (shared_settings: prompt.default.script / prompt.default.montage).
    const [row] = isDemo() ? [] : await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${"prompt.default." + a.key}`;
    if (!row && !isDemo()) return { error: "Standart prompt hali bazada yo'q — kompyuterdagi YtAuto ilovasini bir marta oching." };
    text = row ? (row.value as string) : before;
  } else if (typeof a.text === "string" && a.text.trim()) text = a.text;
  else if (a.edits?.length) {
    for (const e of a.edits) {
      const count = e.find ? text.split(e.find).length - 1 : 0;
      if (count !== 1) return { error: `Promptda "${e.find.slice(0, 60)}" ${count === 0 ? "topilmadi" : `${count} marta uchradi`} — o'zgarish aniq emas.` };
      text = text.replace(e.find, () => e.replace);
    }
  } else return { error: "Prompt o'zgarishi berilmagan." };
  if (a.key === "script" && !text.includes("{topic}")) return { error: "Ssenariy promptida {topic} bo'lishi shart (mavzu shu joyga qo'yiladi)." };
  if (text.length > 40000) return { error: "Prompt juda uzun." };
  return { text, before };
}
