import "server-only";
import { channelAction, getChannelState } from "./channel";
import { assignAsset, forgetAssets } from "./channel-assets";
import { queueCommand } from "./commands";
import { getConfig, saveConfig } from "./config";
import { applyPatch, toDraft, type ConfigPatch } from "./config-draft";
import { currentAccountId, isGuest } from "./db";
import { McpToolError } from "./demo-video";
import { getRuns } from "./history";
import { getTemplates, getVoice } from "./library";
import { getMachines } from "./machines";
import { addTrack, attachTrack, getLibrary, removeTrack, setMusicSettings } from "./music";
import { getSchedule, saveSchedule, type Schedule } from "./schedule";
import { generateTags, tagsPrep } from "./tags";
import { applyAction, getPrompts } from "./topics";
import type { Action, PromptKey } from "./types";
import { channelList, findChannel, switchChannel } from "./youtube";

/**
 * Botda foydalanuvchi qo'lda qila oladigan qolgan ishlar MCP orqali: video amallari (hozir chiqarish, qayta urinish, bekor qilish…),
 * sozlamalar, ish jadvali, promptlar, kanal va auditoriya tahlili, g'oyalar, teglar, musiqa, shablon/ovozlar, kanallar, kompyuterlar.
 * Hammasi bot UI ishlatadigan funksiyalar orqali (bir xil tekshiruvlar) va hisob kontekstida (RLS).
 */
type Json = Record<string, unknown>;
type Run = <T>(fn: () => Promise<T>) => Promise<T>;
const fail = (m: string): never => { throw new McpToolError(m); };
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const s = (description: string, extra: Json = {}) => ({ type: "string", description, ...extra });
const id = (description = "Topic id from list_topics") => ({ type: "integer", minimum: 1, description });
const RO = { readOnlyHint: true, openWorldHint: false };
const RW = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const ownerOnly = (what: string) => { if (isGuest()) fail(`${what} faqat asosiy hisob egasi qiladi (qo'shimcha token bilan emas).`); };
/** Bot xabari bilan natija: muvaffaqiyatsiz bo'lsa - Claude ko'rishi uchun xato. */
const result = (r: { ok: boolean; message: string }) => { if (!r.ok) fail(r.message); return r; };

// ------------------------------------------------------------------ video amallari
const TOPIC_ACTIONS = ["publish_now", "cancel_publish_now", "upload_ready", "cancel_upload_ready", "retry", "retry_settings", "cancel", "force_new_upload", "reschedule"] as const;

async function topicAction(a: Json) {
  const n = Number(a.id);
  if (!Number.isInteger(n) || n <= 0) fail("id butun son bo'lsin.");
  const kind = String(a.action ?? "") as (typeof TOPIC_ACTIONS)[number];
  if (!TOPIC_ACTIONS.includes(kind)) fail(`action: ${TOPIC_ACTIONS.join(", ")}.`);
  if (kind === "reschedule") {
    const at = String(a.publish_at ?? "").trim();
    if (!at) fail("reschedule uchun publish_at kerak (\"YYYY-MM-DD HH:mm\", kanal vaqt zonasida).");
    return result(await applyAction({ type: "reschedule", id: n, publishAt: at }));
  }
  if (kind === "cancel" && a.confirm !== true) fail("cancel uchun confirm: true kerak — faqat foydalanuvchi bekor qilishni so'ragan bo'lsa.");
  return result(await applyAction({ type: kind, id: n } as Action));
}

// ------------------------------------------------------------------ sozlamalar
async function updateSettings(a: Json) {
  const patch = a.patch;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) fail("patch obyekt bo'lsin: { bo'lim: { maydon: qiymat } } (get_settings dagi tuzilish).");
  const saved = await saveConfig(applyPatch(toDraft(await getConfig()), patch as ConfigPatch));
  return { ok: true, message: "Sozlamalar saqlandi — yangi videolardan boshlab qo'llanadi.", settings: saved };
}

async function updateSchedule(a: Json) {
  ownerOnly("Kompyuter ish jadvalini");
  const keys: (keyof Schedule)[] = ["enabled", "startTime", "endTime", "timeZoneId", "wakeToRun", "executionLimitHours"];
  const input: Partial<Schedule> = {};
  for (const k of keys) if (a[k] !== undefined) (input as Json)[k] = a[k];
  if (!Object.keys(input).length) fail("Hech qanday maydon berilmadi.");
  return { ok: true, schedule: await saveSchedule(input) };
}

// ------------------------------------------------------------------ promptlar
async function updatePrompt(a: Json) {
  const key = String(a.key ?? "") as PromptKey;
  if (key !== "script" && key !== "montage") fail("key: script yoki montage.");
  const edits = Array.isArray(a.edits) ? (a.edits as Json[]).map((e) => ({ find: String(e?.find ?? ""), replace: String(e?.replace ?? "") })) : undefined;
  return result(await applyAction({ type: "update_prompt", key, text: typeof a.text === "string" ? a.text : undefined, edits, reset: a.reset === true }));
}

// ------------------------------------------------------------------ kanal va auditoriya tahlili, g'oyalar
async function channelAnalysis() {
  const st = await getChannelState();
  return {
    connected: st.connected, channel: st.channelTitle,
    style: { status: st.status, error: st.error, analyzed_at: st.analyzedAt, used_in_prompts: st.enabled, context: st.context },
    audience: st.audience,
    ideas: st.suggestions,
    note: "Nothing runs automatically: start_channel_analysis starts a new run (style = latest 3 videos' editing/voice/script; audience = most liked/commented videos, conclusions, design prompt, 2 topics, then 5 new ideas). It runs in the background (1-4 min); call get_channel_analysis again to see the result.",
  };
}

async function startAnalysis(a: Json) {
  const kind = String(a.kind ?? "");
  if (kind !== "style" && kind !== "audience") fail("kind: style yoki audience.");
  return result(await channelAction(kind === "style" ? { action: "analyze" } : { action: "audience" }));
}

async function setContext(a: Json) {
  if (typeof a.enabled !== "boolean") fail("enabled: true yoki false.");
  return result(await channelAction({ action: "toggle", enabled: a.enabled as boolean }));
}

async function ideaAction(a: Json) {
  const n = Number(a.id);
  if (!Number.isInteger(n) || n <= 0) fail("id butun son bo'lsin (get_channel_analysis → ideas).");
  if (a.action === "accept") return result(await channelAction({ action: "accept", id: n }));
  if (a.action === "dismiss") return result(await channelAction({ action: "dismiss", id: n }));
  return fail("action: accept yoki dismiss.");
}

// ------------------------------------------------------------------ teglar
async function tagsTool(a: Json, run: Run) {
  const prep = await run(tagsPrep);
  const tags = await generateTags({ topic: String(a.topic ?? ""), notes: String(a.notes ?? ""), title: String(a.title ?? ""), script: String(a.script ?? "") }, prep);
  return { tags, hint: "Pass them as tags in add_topics / update_topics (or edit them first)." };
}

// ------------------------------------------------------------------ musiqa
async function musicAction(a: Json, run: Run) {
  const act = String(a.action ?? "");
  const track = String(a.track_id ?? "");
  if (act === "add") return addTrack(track, run, await run(async () => currentAccountId()));
  if (act === "remove") return run(() => removeTrack(track));
  if (act === "attach") return run(() => attachTrack(track));
  if (act === "settings") return { library: await run(() => setMusicSettings({ enabled: a.enabled, volume: a.volume })), message: "Saqlandi." };
  return fail("action: add, remove, attach yoki settings.");
}

// ------------------------------------------------------------------ shablon va ovozlar
async function assets() {
  const [templates, voices] = await Promise.all([getTemplates(), getVoice()]);
  return { templates, voices };
}

async function assignAssetTool(a: Json) {
  ownerOnly("Shablon/ovozni kanalga biriktirishni");
  const kind = String(a.kind ?? "");
  if (kind !== "template" && kind !== "voice") fail("kind: template yoki voice.");
  await assignAsset(kind as "template" | "voice", String(a.name ?? ""), String(a.channel_id ?? "").trim());
  return { ok: true, message: a.channel_id ? "Kanalga biriktirildi: faqat shu kanalda ishlatiladi." : "Umumiy qilindi: hamma kanallarda ishlatiladi." };
}

async function deleteTemplate(a: Json) {
  ownerOnly("Shablonni o'chirishni");
  if (a.confirm !== true) fail("confirm: true kerak — faqat foydalanuvchi o'chirishni so'ragan bo'lsa.");
  const machine = String(a.machine ?? ""), name = String(a.name ?? "");
  if (!machine || !name) fail("machine va name kerak (get_templates_and_voices).");
  await queueCommand(machine, "delete_template", name);
  if (!(await getTemplates()).some((t) => t.name === name && t.machine !== machine)) await forgetAssets("template", [name]);
  return { ok: true, message: "O'chirish so'rovi yuborildi: kompyuter darhol bajaradi (o'chiq bo'lsa - yoqilganda)." };
}

// ------------------------------------------------------------------ kanallar
async function channels() {
  const l = await channelList();
  return {
    active: l.active,
    channels: l.channels.map((c) => ({ id: c.id, title: c.title, active: c.id === l.active, expired: !!c.expired, connected_at: c.connectedAt })),
    note: "Connecting a new channel needs Google sign-in in the bot (Settings → Channels). switch_channel changes the active channel of the bot (the plain ytauto MCP server follows it; ytauto-<channel> servers stay bound to their own channel).",
  };
}

async function switchTool(a: Json) {
  const ch = String(a.channel_id ?? "").trim();
  if (!ch) fail("channel_id kerak (list_channels).");
  if (!(await findChannel(ch))) fail(`Kanal ${ch} bu hisobga ulanmagan.`);
  const title = await switchChannel(ch);
  return { ok: true, message: `Faol kanal: ${title}.` };
}

// ------------------------------------------------------------------ ro'yxat
export const BOT_TOOLS = [
  {
    name: "topic_action", title: "Video action (publish now, retry, cancel…)",
    description: "The buttons on a video in the bot: publish_now (make and publish as soon as possible), cancel_publish_now, upload_ready (upload an already made video now), cancel_upload_ready, retry (failed / needs attention), retry_settings (retry with current settings), cancel (stop and cancel the video; needs confirm: true), force_new_upload (upload the made video again as a new YouTube video), reschedule (new publish_at for a made, not yet published video). list_topics shows which are possible.",
    inputSchema: obj({
      id: id(), action: { type: "string", enum: [...TOPIC_ACTIONS] },
      publish_at: s("For reschedule: local time \"YYYY-MM-DD HH:mm\" in the channel time zone"),
      confirm: { type: "boolean", description: "Required true for cancel: the user asked to cancel this video" },
    }, ["id", "action"]),
    annotations: { ...RW, destructiveHint: true },
  },
  { name: "get_settings", title: "Get bot settings", description: "All settings of the bot (Settings tab): gemini (models, temperature, saved keys - only hints), claude, voice profiles and VoiceStudio, limits, defaults (format, template, voice), youtube (publish time, time zone, category, flags, default tags/description), openFilm (render), visuals (real media, stock, style review), subtitles (designed style, fonts, colours). Secrets are never returned.", inputSchema: obj({}), annotations: RO },
  {
    name: "update_settings", title: "Change bot settings",
    description: "Changes settings with a patch: only the given sections and fields change, e.g. {\"subtitles\": {\"style\": \"karaoke\", \"uppercase\": true}} or {\"youtube\": {\"publishTime\": \"18:00\"}}. Use the exact structure and field names of get_settings. Applies to new videos. Change only what the user asked for.",
    inputSchema: obj({ patch: { type: "object", description: "{ section: { field: value } } in get_settings structure" } }, ["patch"]),
    annotations: RW,
  },
  { name: "get_schedule", title: "Get PC work schedule", description: "When the user's PC makes videos: enabled, startTime/endTime (HH:mm), timeZoneId, wakeToRun, executionLimitHours.", inputSchema: obj({}), annotations: RO },
  {
    name: "update_schedule", title: "Change PC work schedule", description: "Changes the PC work schedule (owner only). Only the given fields change.",
    inputSchema: obj({
      enabled: { type: "boolean" }, startTime: s("HH:mm"), endTime: s("HH:mm"), timeZoneId: s("IANA time zone, e.g. Asia/Tashkent"),
      wakeToRun: { type: "boolean", description: "Wake the PC from sleep to run" }, executionLimitHours: { type: "number", minimum: 1, maximum: 24 },
    }),
    annotations: RW,
  },
  { name: "get_prompts", title: "Get AI prompts", description: "The script prompt (Gemini) and the montage prompt (Claude) the user edits in Settings → AI and prompts.", inputSchema: obj({}), annotations: RO },
  {
    name: "update_prompt", title: "Change an AI prompt",
    description: "Changes the script (Gemini) or montage (Claude) prompt: full new text, or find/replace edits, or reset to the default. Placeholders like {topic} must stay.",
    inputSchema: obj({
      key: { type: "string", enum: ["script", "montage"] }, text: s("Full new prompt text"),
      edits: { type: "array", items: obj({ find: s("Exact text to find"), replace: s("Replacement") }, ["find", "replace"]) },
      reset: { type: "boolean", description: "true = back to the default prompt" },
    }, ["key"]),
    annotations: RW,
  },
  { name: "get_channel_analysis", title: "Channel and audience analysis", description: "The Channel tab: channel style analysis (latest 3 videos: script, editing, voice, subtitles; used in prompts), audience analysis (most liked and commented videos with topic, thumbnail design and comment themes, conclusions, audience requirements, design prompt, 2 new topics, analysis time) and the 5 current ideas based on it.", inputSchema: obj({}), annotations: RO },
  {
    name: "start_channel_analysis", title: "Start channel / audience analysis",
    description: "Starts a new analysis with Gemini in the background (uses the user's Gemini quota; run only when the user asks): style = latest 3 videos (1-3 min); audience = most liked/commented videos, conclusions, design prompt, 2 topics, then 5 new ideas replace the old unreviewed ones (2-4 min). Then poll get_channel_analysis.",
    inputSchema: obj({ kind: { type: "string", enum: ["style", "audience"] } }, ["kind"]),
    annotations: RW,
  },
  { name: "set_channel_context", title: "Use channel style in prompts", description: "Turns on/off adding the channel style analysis to the script and montage prompts (the analysis itself is kept).", inputSchema: obj({ enabled: { type: "boolean" } }, ["enabled"]), annotations: RW },
  {
    name: "idea_action", title: "Accept or dismiss an idea",
    description: "One of the ideas from get_channel_analysis: accept = add it to the queue as a topic (with its hook), dismiss = never suggest it again.",
    inputSchema: obj({ id: id("Idea id from get_channel_analysis ideas"), action: { type: "string", enum: ["accept", "dismiss"] } }, ["id", "action"]),
    annotations: RW,
  },
  {
    name: "generate_tags", title: "Generate YouTube tags",
    description: "Gemini suggests ~12 YouTube tags for a video (same as the bot's «Gemini bilan yaratish» button). Pass the result as tags in add_topics/update_topics.",
    inputSchema: obj({ topic: s("Video subject"), notes: s("Notes"), title: s("YouTube title, if known"), script: s("Narration, if known") }),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  { name: "get_music_library", title: "Get music library", description: "Background music library: enabled, volume, tracks (id, title, artist, genres, duration) of this channel and shared ones.", inputSchema: obj({}), annotations: RO },
  {
    name: "music_action", title: "Change music library",
    description: "add = add a track by id from the catalog, remove = remove a track, attach = use a shared track in this channel, settings = enabled/volume.",
    inputSchema: obj({
      action: { type: "string", enum: ["add", "remove", "attach", "settings"] }, track_id: s("Track id"),
      enabled: { type: "boolean" }, volume: { type: "number", description: "Music volume (settings)" },
    }, ["action"]),
    annotations: RW,
  },
  { name: "get_templates_and_voices", title: "Get templates and voices", description: "Templates and voice profiles available on the user's PCs (with machine, and which channel they are assigned to).", inputSchema: obj({}), annotations: RO },
  {
    name: "assign_asset", title: "Assign a template or voice to a channel",
    description: "Makes a template or voice belong to one channel (channel_id from list_channels) or shared by all channels (channel_id empty). Owner only.",
    inputSchema: obj({ kind: { type: "string", enum: ["template", "voice"] }, name: s("Template or voice profile name"), channel_id: s("YouTube channel id, or \"\" = shared") }, ["kind", "name"]),
    annotations: RW,
  },
  {
    name: "delete_template", title: "Delete a template", description: "Deletes a template from one PC. Only when the user asked; needs confirm: true. Owner only.",
    inputSchema: obj({ machine: s("PC name from get_templates_and_voices"), name: s("Template name"), confirm: { type: "boolean", const: true } }, ["machine", "name", "confirm"]),
    annotations: { ...RW, destructiveHint: true },
  },
  { name: "list_channels", title: "List YouTube channels", description: "The user's connected YouTube channels and which one is active in the bot.", inputSchema: obj({}), annotations: RO },
  { name: "switch_channel", title: "Switch active channel", description: "Makes another connected channel active in the bot (same as the channel menu at the top of every bot tab).", inputSchema: obj({ channel_id: s("Channel id from list_channels") }, ["channel_id"]), annotations: RW },
  { name: "get_machines", title: "Get PCs status", description: "The user's PCs: online, app/agent/worker state, current job, version, checks.", inputSchema: obj({}), annotations: RO },
  { name: "get_worker_runs", title: "Get worker runs", description: "Latest worker runs on the PCs (Activity tab): when, how long, which videos, resources.", inputSchema: obj({ limit: { type: "integer", minimum: 1, maximum: 100 } }), annotations: RO },
] as const;

const db = (f: (a: Json) => Promise<unknown>) => (a: Json, run: Run) => run(() => f(a));

export const BOT_HANDLERS: Record<string, (a: Json, run: Run) => Promise<unknown>> = {
  topic_action: db(topicAction),
  get_settings: db(() => getConfig()),
  update_settings: db(updateSettings),
  get_schedule: db(() => getSchedule()),
  update_schedule: db(updateSchedule),
  get_prompts: db(() => getPrompts()),
  update_prompt: db(updatePrompt),
  get_channel_analysis: db(channelAnalysis),
  start_channel_analysis: db(startAnalysis),
  set_channel_context: db(setContext),
  idea_action: db(ideaAction),
  generate_tags: tagsTool,
  get_music_library: db(() => getLibrary()),
  music_action: musicAction,
  get_templates_and_voices: db(assets),
  assign_asset: db(assignAssetTool),
  delete_template: db(deleteTemplate),
  list_channels: db(channels),
  switch_channel: db(switchTool),
  get_machines: db(() => getMachines()),
  get_worker_runs: db((a) => getRuns(Math.min(100, Math.max(1, Number(a.limit) || 40)))),
};
