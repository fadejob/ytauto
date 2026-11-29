import "server-only";
import { sql } from "./db";
import { isDemo } from "./demo";
import { BUCKET, removeObjects, signDownload, storageCfg } from "./storage";
import type { MusicCatalog, MusicLibrary, MusicTrack, MusicView } from "./types";
import { activeChannelId, channelList } from "./youtube";

/**
 * Fon musiqasi kutubxonasi (har hisobniki, shared_settings['music.library'] - bitta JSON, bazaga yangi jadval kerak emas).
 *
 * Oqim: bot Openverse'dan (CC0 / CC BY musiqa, asosan Jamendo) ro'yxat ko'rsatadi - qidiruv brauzerdan to'g'ridan-to'g'ri (Openverse CORS'ga
 * ruxsat beradi, cheklov har foydalanuvchiga alohida). «Ishlatish» bosilganda server trekni Openverse'dan id bo'yicha QAYTA tekshiradi
 * (litsenziya brauzerdan kelganiga ishonilmaydi), faylni yuklab Supabase Storage'ga qo'yadi va kutubxonaga yozadi.
 * Desktop ilova sozlamalarni o'qiganda kutubxonani ham oladi, faylni bir marta yuklab oladi va har videoga navbat bilan bitta trek qo'yadi;
 * YouTube tavsifiga muallif (CC BY talabi) avtomatik yoziladi.
 *
 * Har YouTube kanalining o'z musiqalari: trekda `channels` - qaysi kanallarga qo'shilgani (bir trek bir nechta kanalda bo'lishi mumkin,
 * fayl bitta). Bo'sh - «umumiy» trek. Kanalning o'z treklari bo'lsa, shu kanal videolari faqat ulardan oladi (avtomatik navbat ham, mavzuga
 * tanlov ham, MCP ham); bo'lmasa - umumiy treklardan. Desktop ham shu qoida bilan tanlaydi (MusicSettings.PickFor).
 *
 * Faqat CC0 va CC BY: BY-SA / BY-ND musiqani videoga qo'shish (sinxronlash) litsenziya bo'yicha "o'zgartirilgan asar" hisoblanadi
 * (BY-ND taqiqlaydi, BY-SA butun videoni shu litsenziyaga majburlaydi), NC - monetizatsiyali kanalga mos emas.
 */
const KEY = "music.library";
/** Bitta kanalda (yoki umumiy ro'yxatda) treklar chegarasi va butun kutubxona chegarasi. */
export const MAX_TRACKS = 30;
const MAX_TOTAL = 150;
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_DURATION_MS = 15 * 60 * 1000;
const URL_DAYS = 365; // desktop yuklab oladigan imzolangan havola; 30 kundan kam qolsa yangilanadi
const OK_LICENSES = new Set(["cc0", "by"]);
/** Openverse audio fayllari shu manbalardan keladi (SSRF'dan himoya: boshqa manzilga so'rov yuborilmaydi). */
const AUDIO_HOSTS = [/^prod-\d+\.storage\.jamendo\.com$/i, /^(.+\.)?jamendo\.com$/i, /^upload\.wikimedia\.org$/i, /^cdn\.freesound\.org$/i];

const DEFAULT: MusicLibrary = { enabled: true, volume: 0.12, tracks: [] };
// Demo: barcha API marshrutlari bitta holatni ko'rishi uchun globalThis'da (har marshrut alohida bundle bo'ladi).
const g = globalThis as unknown as { __ytautoDemoMusic?: MusicLibrary };
const demo = () => (g.__ytautoDemoMusic ??= { ...DEFAULT, tracks: [], topics: {} });

async function read(lock = false): Promise<MusicLibrary> {
  if (isDemo()) return structuredClone(demo());
  const [row] = lock
    ? await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${KEY} FOR UPDATE`
    : await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${KEY}`;
  if (!row) return { ...DEFAULT, tracks: [] };
  try {
    const v = JSON.parse(row.value as string) as Partial<MusicLibrary>;
    const topics: Record<string, string> = {};
    if (v.topics && typeof v.topics === "object")
      for (const [k, val] of Object.entries(v.topics)) if (/^\d{1,12}$/.test(k) && typeof val === "string" && val) topics[k] = val;
    const tracks = (Array.isArray(v.tracks) ? v.tracks : []).map((t) => ({ ...t, channels: Array.isArray(t.channels) ? t.channels.filter((c) => typeof c === "string" && c) : [] }));
    return { enabled: v.enabled !== false, volume: clampVolume(v.volume), tracks, topics };
  } catch { return { ...DEFAULT, tracks: [] }; }
}

async function write(lib: MusicLibrary) {
  if (isDemo()) { g.__ytautoDemoMusic = structuredClone(lib); return; }
  await sql()`
    INSERT INTO ytauto.shared_settings(key, value, updated_at_utc) VALUES (${KEY}, ${JSON.stringify(lib)}, now())
    ON CONFLICT (account_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at_utc = now()`;
}

/** Kanalning o'z treklari (kanal berilmagan yoki ulanmagan bo'lsa bo'sh). */
const ownOf = (lib: MusicLibrary, channel: string) => (channel ? lib.tracks.filter((t) => t.channels?.includes(channel)) : []);
/** Umumiy treklar: hech bir kanalga qo'shilmagan. */
const sharedOf = (lib: MusicLibrary) => lib.tracks.filter((t) => !t.channels?.length);
/**
 * Kanal videolari uchun treklar: kanalning o'z treklari, bo'lmasa umumiylari. Kanal yo'q ("") - hamma trek.
 * Desktop'dagi MusicSettings.Pool bilan bir xil qoida.
 */
export const tracksFor = (lib: MusicLibrary, channel: string) => (!channel ? lib.tracks : ownOf(lib, channel).length ? ownOf(lib, channel) : sharedOf(lib));

/** So'rov kanali (bot - faol kanal, kanal MCP'si - bog'langan kanal); ulanmagan bo'lsa "". */
async function requestChannel(): Promise<{ id: string; title: string }> {
  const [l, id] = await Promise.all([channelList(), activeChannelId()]);
  const ch = l.channels.find((c) => c.id === id);
  return ch ? { id: ch.id, title: ch.title } : { id: "", title: "" };
}

/** Brauzerga: kutubxona + qaysi kanal uchun ko'rsatilayotgani. */
async function view(lib: MusicLibrary): Promise<MusicView> {
  const ch = await requestChannel();
  return { ...lib, channel: ch.id, channelTitle: ch.title };
}

const clampVolume = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.min(0.2, Math.max(0.03, Math.round(v * 100) / 100)) : DEFAULT.volume);

/** Kutubxona; muddati yaqinlashgan yuklab olish havolalari shu yerda yangilanadi (desktop doim ishlaydigan havola oladi). */
export async function getLibrary(): Promise<MusicView> {
  return view(await refreshLinks());
}

async function refreshLinks(): Promise<MusicLibrary> {
  const lib = await read();
  if (isDemo() || lib.tracks.length === 0) return lib;
  const soon = Date.now() + 30 * 86400_000;
  const stale = lib.tracks.filter((t) => t.storagePath && Date.parse(t.urlExpiresAt) < soon);
  if (stale.length === 0) return lib;
  const locked = await read(true);
  for (const t of locked.tracks) {
    if (!t.storagePath || Date.parse(t.urlExpiresAt) >= soon) continue;
    try { t.url = await signDownload(t.storagePath, URL_DAYS * 86400); t.urlExpiresAt = new Date(Date.now() + URL_DAYS * 86400_000).toISOString(); }
    catch { /* keyingi ochilishda qayta urinadi */ }
  }
  await write(locked);
  return locked;
}

export async function setMusicSettings(i: { enabled?: unknown; volume?: unknown }): Promise<MusicView> {
  const lib = await read(true);
  if (typeof i.enabled === "boolean") lib.enabled = i.enabled;
  if (i.volume !== undefined) lib.volume = clampVolume(Number(i.volume));
  await write(lib);
  return view(lib);
}

/** Kanalga trek qo'shish chegarasi (kanal yo'q bo'lsa - umumiy ro'yxat chegarasi). */
function checkRoom(lib: MusicLibrary, channel: string) {
  const n = channel ? ownOf(lib, channel).length : sharedOf(lib).length;
  if (n >= MAX_TRACKS) throw new Error(`${channel ? "Bu kanalda" : "Umumiy ro'yxatda"} ko'pi bilan ${MAX_TRACKS} ta trek bo'ladi — avval keraksizini olib tashlang.`);
}

/** Kutubxonadagi trekni so'rov kanaliga qo'shadi (masalan umumiy trekni shu kanalga olish) - fayl qayta yuklanmaydi. */
export async function attachTrack(idRaw: string): Promise<{ library: MusicView; message: string }> {
  const id = String(idRaw ?? "").trim().toLowerCase();
  const ch = await requestChannel();
  if (!ch.id) throw new Error("Avval YouTube kanalini ulang — musiqa kanalga qo'shiladi.");
  const lib = await read(true);
  const t = lib.tracks.find((x) => x.id === id);
  if (!t) throw new Error("Trek kutubxonada topilmadi.");
  if (t.channels?.includes(ch.id)) return { library: await view(lib), message: "Bu trek allaqachon shu kanalda." };
  checkRoom(lib, ch.id);
  t.channels = [...(t.channels ?? []), ch.id];
  await write(lib);
  return { library: await view(lib), message: `«${t.title}» «${ch.title}» kanaliga qo'shildi.` };
}

type OvTrack = {
  id: string; title?: string; creator?: string; license?: string; license_version?: string; license_url?: string; foreign_landing_url?: string;
  url?: string; duration?: number | null; genres?: string[] | null; attribution?: string; category?: string | null;
};

/** Trek Openverse'dan id bo'yicha olinadi va tekshiriladi: faqat CC0/CC BY musiqa, ma'lum manbadan, 15 daqiqagacha. */
async function fetchOpenverse(id: string): Promise<OvTrack & { url: string }> {
  const r = await fetch(`https://api.openverse.org/v1/audio/${id}/`, { headers: { "User-Agent": "YtAuto/1.0 (background music picker)" }, cache: "no-store" });
  if (r.status === 404) throw new Error("Trek Openverse'da topilmadi (o'chirilgan bo'lishi mumkin).");
  if (!r.ok) throw new Error(`Openverse javob bermadi (HTTP ${r.status}). Birozdan keyin qayta urinib ko'ring.`);
  const t = (await r.json()) as OvTrack;
  if (!OK_LICENSES.has((t.license ?? "").toLowerCase())) throw new Error("Bu trek litsenziyasi videoga mos emas: faqat CC0 yoki CC BY ishlatiladi.");
  if (t.category && t.category !== "music") throw new Error("Bu musiqa emas (ovoz effekti yoki yozuv).");
  if ((t.duration ?? 0) > MAX_DURATION_MS) throw new Error("Trek juda uzun (15 daqiqadan ortiq).");
  let u: URL;
  try { u = new URL(t.url ?? ""); } catch { throw new Error("Trek fayli manzili yo'q."); }
  if (u.protocol !== "https:" || !AUDIO_HOSTS.some((h) => h.test(u.hostname))) throw new Error("Trek fayli ishonchsiz manzilda.");
  return { ...t, url: u.toString() };
}

/** Faylni hajm chegarasi bilan yuklab oladi (oqim bo'yicha - katta faylni oxirigacha o'qimaydi). */
async function download(url: string): Promise<{ bytes: Uint8Array; type: string }> {
  const r = await fetch(url, { headers: { "User-Agent": "YtAuto/1.0" }, redirect: "follow", cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`Trek faylini yuklab bo'lmadi (HTTP ${r.status}).`);
  const type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!type.startsWith("audio/")) throw new Error("Manba audio fayl qaytarmadi.");
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) throw new Error("Trek fayli juda katta (40 MB dan ortiq).");
  const reader = r.body.getReader();
  const parts: Uint8Array[] = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) { await reader.cancel(); throw new Error("Trek fayli juda katta (40 MB dan ortiq)."); }
    parts.push(value);
  }
  if (total < 10_000) throw new Error("Trek fayli bo'sh yoki buzilgan.");
  const bytes = new Uint8Array(total); let o = 0;
  for (const p of parts) { bytes.set(p, o); o += p.byteLength; }
  return { bytes, type };
}

const extOf = (type: string) => (type === "audio/mpeg" || type === "audio/mp3" ? ".mp3" : type === "audio/ogg" ? ".ogg" : type === "audio/wav" || type === "audio/x-wav" ? ".wav" : type === "audio/flac" ? ".flac" : ".mp3");

/**
 * «Ishlatish»: trek serverga (Storage) yuklanadi va kutubxonaga qo'shiladi.
 * Openverse so'rovi, faylni yuklab olish (40 MB gacha) va Storage'ga yuklash baza tranzaksiyasidan TASHQARIDA (1–10 s) - ulanish
 * band turmaydi; bazaga faqat boshida (tekshiruv) va oxirida (yozish) qisqa murojaat (run).
 */
export async function addTrack(idRaw: string, run: <T>(fn: () => Promise<T>) => Promise<T>, accountId: string): Promise<{ library: MusicView; message: string }> {
  const id = String(idRaw ?? "").trim().toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Trek identifikatori noto'g'ri.");
  const [before, ch] = await run(() => Promise.all([read(), requestChannel()]));
  // Boshqa kanalda (yoki umumiy) bor trek - faylni qayta yuklamasdan shu kanalga qo'shiladi.
  if (before.tracks.some((t) => t.id === id)) {
    if (!ch.id) return { library: await run(() => view(before)), message: "Bu trek allaqachon kutubxonada." };
    return run(() => attachTrack(id));
  }
  checkRoom(before, ch.id);
  if (before.tracks.length >= MAX_TOTAL) throw new Error(`Kutubxonada jami ko'pi bilan ${MAX_TOTAL} ta trek bo'ladi — keraksizlarini o'chiring.`);

  const t = await fetchOpenverse(id);
  const base: Omit<MusicTrack, "storagePath" | "url" | "urlExpiresAt"> = {
    id, title: (t.title ?? "").trim().slice(0, 200) || "Nomsiz trek", creator: (t.creator ?? "").trim().slice(0, 200),
    license: (t.license ?? "").toLowerCase(), licenseVersion: t.license_version ?? "", licenseUrl: t.license_url ?? "",
    landingUrl: t.foreign_landing_url ?? "", durationSec: Math.round((t.duration ?? 0) / 1000), genres: (t.genres ?? []).slice(0, 6),
    attribution: (t.attribution ?? "").slice(0, 500), previewUrl: t.url, addedAt: new Date().toISOString(),
    channels: ch.id ? [ch.id] : [],
  };
  let track: MusicTrack;
  if (isDemo()) {
    track = { ...base, storagePath: "", url: t.url, urlExpiresAt: new Date(Date.now() + URL_DAYS * 86400_000).toISOString() };
  } else {
    const file = await download(t.url);
    const path = `acc/${accountId}/music/${id}${extOf(file.type)}`;
    const { url, headers } = storageCfg();
    const up = await fetch(`${url}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST", headers: { apikey: headers.apikey, "Content-Type": file.type, "x-upsert": "true" }, body: Buffer.from(file.bytes),
    });
    if (!up.ok) throw new Error(`Serverga yuklab bo'lmadi (Storage HTTP ${up.status}).`);
    track = { ...base, storagePath: path, url: await signDownload(path, URL_DAYS * 86400), urlExpiresAt: new Date(Date.now() + URL_DAYS * 86400_000).toISOString() };
  }

  const lib = await run(async () => {
    const l = await read(true); // yuklash vaqtida boshqa qurilmadan o'zgargan bo'lishi mumkin
    const same = l.tracks.find((x) => x.id === id);
    if (same) { if (ch.id && !same.channels?.includes(ch.id)) { same.channels = [...(same.channels ?? []), ch.id]; await write(l); } }
    else {
      try { checkRoom(l, ch.id); if (l.tracks.length >= MAX_TOTAL) throw new Error(`Kutubxona to'lgan (${MAX_TOTAL} ta).`); }
      catch (e) { if (track.storagePath) await removeObjects([track.storagePath]); throw e; }
      l.tracks.push(track);
      await write(l);
    }
    return view(l);
  });
  return { library: lib, message: `Qo'shildi: «${track.title}»${ch.id ? ` («${ch.title}» kanali)` : ""}. Kompyuter keyingi videolarda fon musiqasi sifatida ishlatadi.` };
}

/**
 * Trekni so'rov kanalidan olib tashlaydi; boshqa kanallarda ham bo'lmasa (yoki umumiy trek bo'lsa) kutubxonadan va Storage'dan o'chiriladi.
 */
export async function removeTrack(idRaw: string): Promise<{ library: MusicView; message: string }> {
  const id = String(idRaw ?? "").trim().toLowerCase();
  const [lib, ch] = await Promise.all([read(true), requestChannel()]);
  const t = lib.tracks.find((x) => x.id === id);
  if (!t) return { library: await view(lib), message: "Trek allaqachon yo'q." };
  if (ch.id && t.channels?.includes(ch.id) && t.channels.length > 1) {
    t.channels = t.channels.filter((c) => c !== ch.id); // boshqa kanallarda qoladi
    await write(lib);
    return { library: await view(lib), message: `«${ch.title}» kanalidan olib tashlandi (boshqa kanallarda qoldi).` };
  }
  lib.tracks = lib.tracks.filter((x) => x.id !== id);
  // Shu trek tanlangan mavzular avtomatik rejimga qaytadi.
  for (const [k, v] of Object.entries(lib.topics ?? {})) if (v === id) delete lib.topics![k];
  await write(lib);
  if (t.storagePath && !isDemo()) { try { await removeObjects([t.storagePath]); } catch { /* fayl qolsa zarari yo'q */ } }
  return { library: await view(lib), message: "Kutubxonadan olib tashlandi." };
}

// ------------------------------------------------------------------ har mavzuning o'z musiqasi

/**
 * Mavzu oynasi, AI chat va MCP uchun: so'rov kanali ishlatadigan treklar qisqacha (imzolangan havolalarsiz).
 * own - kanalning o'z treklari bormi (yo'q bo'lsa umumiylari ko'rsatiladi).
 */
export async function musicCatalog(): Promise<MusicCatalog> {
  const [lib, ch] = await Promise.all([read(), requestChannel()]);
  return {
    enabled: lib.enabled, own: ownOf(lib, ch.id).length > 0,
    tracks: tracksFor(lib, ch.id).map((t) => ({ id: t.id, title: t.title, creator: t.creator, durationSec: t.durationSec, genres: t.genres ?? [] })),
  };
}

/** Mavzu id → tanlov ("none" yoki trek id). Yo'q - avtomatik. */
export async function topicMusicMap(): Promise<Record<string, string>> {
  return (await read()).topics ?? {};
}

/** Tanlovni tekshiradi: "" (avtomatik), "none" yoki so'rov kanali musiqalaridagi trek. Xato bo'lsa matn. */
export async function checkTopicMusic(values: (string | undefined)[]): Promise<string | null> {
  const want = values.map((v) => (v ?? "").trim().toLowerCase()).filter((v) => v && v !== "none");
  if (want.length === 0) return null;
  const [lib, ch] = await Promise.all([read(), requestChannel()]);
  const ids = new Set(tracksFor(lib, ch.id).map((t) => t.id));
  const bad = want.find((v) => !ids.has(v));
  if (!bad) return null;
  return lib.tracks.some((t) => t.id === bad)
    ? `Bu trek ${ch.title ? `«${ch.title}» kanali` : "shu kanal"} musiqalarida yo'q — shu kanal musiqalaridan birini tanlang yoki trekni Sozlamalar → Fon musiqasi'da shu kanalga qo'shing.`
    : "Tanlangan fon musiqasi kutubxonada yo'q (o'chirilgan bo'lishi mumkin) — boshqasini tanlang.";
}

/**
 * Mavzular tanlovini yozadi ("" - avtomatik, ya'ni yozuv o'chiriladi). Mavzu amali bilan bitta tranzaksiyada.
 * Bazada endi yo'q mavzularning yozuvlari shu yerda tozalanadi (JSON o'smasin).
 */
export async function setTopicMusic(entries: { id: number; music: string | undefined }[]) {
  const todo = entries.filter((e) => e.music !== undefined);
  if (todo.length === 0) return;
  const lib = await read(true);
  const topics = { ...(lib.topics ?? {}) };
  for (const e of todo) {
    const v = (e.music ?? "").trim().toLowerCase();
    if (!v) delete topics[String(e.id)];
    else topics[String(e.id)] = v;
  }
  const keys = Object.keys(topics).map(Number);
  if (!isDemo() && keys.length > 0) {
    const alive = new Set((await sql()`SELECT id::int AS id FROM ytauto.jobs WHERE id = ANY(${keys})`).map((r) => r.id as number));
    for (const k of keys) if (!alive.has(k)) delete topics[String(k)];
  }
  lib.topics = topics;
  await write(lib);
}
