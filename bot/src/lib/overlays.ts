import "server-only";
import crypto from "node:crypto";
import { currentAccountId, sql } from "./db";
import { isDemo } from "./demo";
import { objectInfo, removeObjects, signDownload, signUpload } from "./storage";
import { activeChannelId } from "./youtube";
import { Status, type OverlayItem } from "./types";

/**
 * Video bezaklari (overlay): foydalanuvchi shaffof fonli rasm (PNG/WebP) yuklaydi, uni videoning qaysi burchagida va qancha kattalikda
 * turishini tanlaydi va 2-3 qatorlik prompt yozadi (montajchiga qo'shimcha istak). Har shablon uchun kod kerak emas - hammasi shu ma'lumot.
 *
 * Saqlash: rasm Supabase Storage'da ("acc/<hisob>/overlay/<id>/overlay.<ext>"), kutubxona - shared_settings['overlays'] (bitta JSON,
 * har bezak bitta kanalniki). Mavzu bezakni tanlaganda jobs.overlay_json ga nusxa yoziladi; kompyuter rasmni bir marta yuklab, o'zida
 * saqlaydi va har kadrga qo'yadi, montajchi esa o'sha burchakni bo'sh qoldiradi. Bezak tahrirlansa yoki o'chirilsa, videosi hali
 * tayyorlanmagan mavzulardagi nusxa ham yangilanadi (tayyor videolar o'zgarmaydi).
 */
const KEY = "overlays";
export const OVERLAY_POSITIONS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export type OverlayPosition = (typeof OVERLAY_POSITIONS)[number];
export const OVERLAY_EXT = [".png", ".webp"];
export const OVERLAY_MAX_BYTES = 10 * 1024 * 1024;
/** Kattalik: kadrning qisqa tomoniga nisbatan foiz (16:9 da balandlik, Shorts'da kenglik) - har formatda bir xil ko'rinadi. */
export const OVERLAY_SIZE = { min: 10, max: 60, default: 38 };
export const OVERLAY_PROMPT_MAX = 600;
const MAX_PER_CHANNEL = 12;
const URL_DAYS = 365;
const REFRESH_DAYS = 30;

export type Overlay = {
  id: string; channel: string; name: string; path: string; url: string; urlExp: number;
  position: OverlayPosition; size: number; prompt: string; createdAt: string;
};
/** Mavzuga (jobs.overlay_json) yoziladigan nusxa - kompyuter shuni o'qiydi. */
export type OverlaySnapshot = { id: string; name: string; url: string; position: OverlayPosition; size: number; prompt: string };
export type OverlayView = OverlayItem;

const g = globalThis as unknown as { __ytautoDemoOverlays?: Overlay[] };

async function read(lock = false): Promise<Overlay[]> {
  if (isDemo()) return structuredClone(g.__ytautoDemoOverlays ?? []);
  const [row] = lock
    ? await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${KEY} FOR UPDATE`
    : await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${KEY}`;
  if (!row) return [];
  try {
    const v = JSON.parse(row.value as string) as { items?: Overlay[] };
    return (Array.isArray(v.items) ? v.items : []).filter((o) => o && typeof o.id === "string" && typeof o.path === "string");
  } catch { return []; }
}

async function write(items: Overlay[]) {
  if (isDemo()) { g.__ytautoDemoOverlays = structuredClone(items); return; }
  await sql()`
    INSERT INTO ytauto.shared_settings(key, value, updated_at_utc) VALUES (${KEY}, ${JSON.stringify({ items })}, now())
    ON CONFLICT (account_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at_utc = now()`;
}

export const snapshotOf = (o: Overlay): OverlaySnapshot => ({ id: o.id, name: o.name, url: o.url, position: o.position, size: o.size, prompt: o.prompt });
const view = (o: Overlay): OverlayView => ({ id: o.id, name: o.name, url: o.url, position: o.position, size: o.size, prompt: o.prompt, createdAt: o.createdAt });

function cleanPosition(v: unknown): OverlayPosition {
  const p = String(v ?? "top-right") as OverlayPosition;
  if (!OVERLAY_POSITIONS.includes(p)) throw new Error(`Joylashuv: ${OVERLAY_POSITIONS.join(", ")}.`);
  return p;
}
function cleanSize(v: unknown): number {
  const n = v === undefined || v === null || v === "" ? OVERLAY_SIZE.default : Math.round(Number(v));
  if (!Number.isFinite(n) || n < OVERLAY_SIZE.min || n > OVERLAY_SIZE.max) throw new Error(`Kattalik ${OVERLAY_SIZE.min}–${OVERLAY_SIZE.max}% oralig'ida bo'lsin.`);
  return n;
}
const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
function cleanPrompt(v: unknown): string {
  const p = String(v ?? "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (p.length > OVERLAY_PROMPT_MAX) throw new Error(`Prompt ${OVERLAY_PROMPT_MAX} belgidan oshmasin (2-3 qator kifoya).`);
  return p;
}

/** Faqat shu hisob papkasidagi bezak fayli. */
const isOverlayPath = (p: string) => isDemo()
  ? /^overlay\/[0-9a-f]{16}\/overlay\.(png|webp)$/.test(p)
  : p.startsWith(`acc/${currentAccountId()}/`) && /^acc\/[0-9a-f-]{36}\/overlay\/[0-9a-f]{16}\/overlay\.(png|webp)$/.test(p);

/** Brauzer (yoki Claude Code curl bilan) rasmni to'g'ridan-to'g'ri Storage'ga yuboradigan bir martalik havola. */
export async function prepareOverlayUpload(i: { filename: string; size: number }): Promise<{ path: string; uploadUrl: string }> {
  const ext = (i.filename.match(/\.[A-Za-z0-9]+$/)?.[0] ?? "").toLowerCase();
  if (!OVERLAY_EXT.includes(ext)) throw new Error("Bezak rasmi PNG yoki WebP bo'lsin (shaffof fon bilan).");
  if (!Number.isFinite(i.size) || i.size <= 0 || i.size > OVERLAY_MAX_BYTES) throw new Error(`Bezak rasmi ${OVERLAY_MAX_BYTES / 1048576} MB gacha bo'lsin.`);
  const id = crypto.randomBytes(8).toString("hex");
  if (isDemo()) return { path: `overlay/${id}/overlay${ext}`, uploadUrl: "" };
  const path = `acc/${currentAccountId()}/overlay/${id}/overlay${ext}`;
  return { path, uploadUrl: await signUpload(path) };
}

/** Havolasi 30 kundan kam qolganlarni yangilaydi (kompyuter uzoq vaqtdan keyin ham yuklab ola olsin). */
async function refreshUrls(items: Overlay[]): Promise<boolean> {
  if (isDemo()) return false;
  let changed = false;
  for (const o of items) {
    if (o.urlExp - Date.now() > REFRESH_DAYS * 86400_000) continue;
    try { o.url = await signDownload(o.path, URL_DAYS * 86400); o.urlExp = Date.now() + URL_DAYS * 86400_000; changed = true; } catch { /* keyingi safar */ }
  }
  return changed;
}

/** So'rov kanalining (bot - faol kanal, kanal MCP'si - bog'langan kanal) bezaklari, yangisi birinchi. */
export async function listOverlays(): Promise<{ channel: string; items: OverlayView[]; limits: typeof OVERLAY_SIZE & { maxPerChannel: number; promptMax: number } }> {
  const [all, channel] = await Promise.all([read(), activeChannelId()]);
  if (await refreshUrls(all)) await write(all).catch(() => {});
  const items = all.filter((o) => o.channel === channel).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(view);
  return { channel, items, limits: { ...OVERLAY_SIZE, maxPerChannel: MAX_PER_CHANNEL, promptMax: OVERLAY_PROMPT_MAX } };
}

/** Kanal bezagi (boshqa kanalnikini mavzuga biriktirib bo'lmaydi). */
export async function channelOverlay(id: string): Promise<Overlay | null> {
  const [all, channel] = await Promise.all([read(), activeChannelId()]);
  return all.find((o) => o.id === id && o.channel === channel) ?? null;
}

export async function createOverlay(b: { path?: unknown; name?: unknown; position?: unknown; size?: unknown; prompt?: unknown }): Promise<{ overlay: OverlayView; message: string }> {
  const path = String(b.path ?? "").trim();
  if (!isOverlayPath(path)) throw new Error("Bezak fayl yo'li noto'g'ri — avval rasmni yuklang.");
  const position = cleanPosition(b.position), size = cleanSize(b.size), prompt = cleanPrompt(b.prompt);
  const channel = await activeChannelId();
  if (!channel && !isDemo()) throw new Error("Avval YouTube kanalini ulang — bezak kanalga biriktiriladi.");
  const urlExp = Date.now() + URL_DAYS * 86400_000;
  let url = `https://picsum.photos/seed/${path.split("/")[1]}/600/400`;
  if (!isDemo()) {
    const info = await objectInfo(path);
    if (!info) throw new Error("Rasm Storage'da topilmadi — yuklash tugamagan bo'lishi mumkin.");
    if (info.size > OVERLAY_MAX_BYTES) { await removeObjects([path]).catch(() => false); throw new Error(`Bezak rasmi ${OVERLAY_MAX_BYTES / 1048576} MB gacha bo'lsin.`); }
    url = await signDownload(path, URL_DAYS * 86400);
  }
  const all = await read(true);
  if (all.filter((o) => o.channel === channel).length >= MAX_PER_CHANNEL) throw new Error(`Bitta kanalda eng ko'pi ${MAX_PER_CHANNEL} ta bezak.`);
  const id = path.split("/").at(-2)!;
  if (all.some((o) => o.id === id)) throw new Error("Bu rasm allaqachon qo'shilgan.");
  const o: Overlay = { id, channel, name: cleanName(b.name) || "Bezak", path, url, urlExp, position, size, prompt, createdAt: new Date().toISOString() };
  all.push(o);
  await write(all);
  return { overlay: view(o), message: `«${o.name}» bezagi qo'shildi. Mavzu oynasida «Bezak» bo'limidan tanlang.` };
}

/** Tayyorlanmagan mavzulardagi nusxani yangilaydi (null - olib tashlaydi). Qaytaradi: nechta mavzu. */
async function syncJobs(id: string, snap: OverlaySnapshot | null): Promise<number> {
  if (isDemo()) return 0;
  const r = await sql()`
    UPDATE ytauto.jobs SET overlay_json = ${snap ? JSON.stringify(snap) : null}, updated_at_utc = now()
    WHERE overlay_json IS NOT NULL AND (overlay_json::jsonb ->> 'id') = ${id}
      AND claimed_by IS NULL AND youtube_video_id IS NULL AND video_archive_path IS NULL
      AND status IN ${sql()([Status.Queued, Status.Failed, Status.NeedsAttention])}`;
  return r.count;
}

export async function updateOverlay(b: { id?: unknown; name?: unknown; position?: unknown; size?: unknown; prompt?: unknown }): Promise<{ overlay: OverlayView; message: string }> {
  const id = String(b.id ?? "");
  const all = await read(true);
  const channel = await activeChannelId();
  const o = all.find((x) => x.id === id && x.channel === channel);
  if (!o) throw new Error("Bezak topilmadi (o'chirilgan yoki boshqa kanalniki).");
  if (b.name !== undefined) o.name = cleanName(b.name) || o.name;
  if (b.position !== undefined) o.position = cleanPosition(b.position);
  if (b.size !== undefined) o.size = cleanSize(b.size);
  if (b.prompt !== undefined) o.prompt = cleanPrompt(b.prompt);
  await write(all);
  const n = await syncJobs(o.id, snapshotOf(o));
  return { overlay: view(o), message: `«${o.name}» saqlandi.${n ? ` ${n} ta tayyorlanmagan mavzuda ham yangilandi.` : ""}` };
}

export async function deleteOverlay(b: { id?: unknown }): Promise<{ message: string }> {
  const id = String(b.id ?? "");
  const all = await read(true);
  const channel = await activeChannelId();
  const o = all.find((x) => x.id === id && x.channel === channel);
  if (!o) throw new Error("Bezak topilmadi (o'chirilgan yoki boshqa kanalniki).");
  await write(all.filter((x) => x.id !== id));
  const n = await syncJobs(id, null);
  if (!isDemo()) await removeObjects([o.path]).catch(() => false);
  return { message: `«${o.name}» o'chirildi.${n ? ` ${n} ta tayyorlanmagan mavzu endi bezaksiz tayyorlanadi.` : ""} Tayyor videolar o'zgarmaydi.` };
}

/** Mavzu uchun: "" / null - bezaksiz; id - shu kanal bezagi nusxasi (topilmasa xato). */
export async function overlayJsonFor(id: string | undefined | null): Promise<string | null> {
  if (!id) return null;
  const o = await channelOverlay(id);
  if (!o) throw new Error(`Bezak topilmadi: "${id}" (shu kanal bezaklaridan tanlang).`);
  return JSON.stringify(snapshotOf(o));
}

export function overlayIdOf(json: string | null | undefined): string {
  if (!json) return "";
  try { return String((JSON.parse(json) as { id?: string }).id ?? ""); } catch { return ""; }
}
