import "server-only";
import { getGeminiKeys } from "./config";
import { geminiGenerate, responseJson } from "./gemini";
import { parseContext, readProfile } from "./channel/store";
import { activeChannelId } from "./youtube";

/**
 * Video teglari (YouTube tags). Mavzuga qo'lda yoki Gemini bilan berilgan teglar `jobs.manual_tags` da (vergul bilan) turadi va
 * yuklashda kanal standart teglari va Gemini yozgan teglar o'rniga ishlatiladi. Bo'sh - avvalgidek avtomatik.
 */
export const TAGS_MAX_CHARS = 500;
const TAG_MAX = 100;
const GEN_COUNT = 12;

/** Tozalash: bo'sh va takror (katta-kichik harf farqisiz) teglar olib tashlanadi, # va < > olib tashlanadi, jami 500 belgigacha. */
export function cleanTags(input: unknown): string[] {
  const raw = Array.isArray(input) ? input.map(String) : typeof input === "string" ? input.split(",") : [];
  const out: string[] = [];
  let chars = 0;
  for (const r of raw) {
    const t = r.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().replace(/^#+/, "").slice(0, TAG_MAX).trim();
    if (!t || out.some((x) => x.toLowerCase() === t.toLowerCase())) continue;
    const add = t.length + (out.length ? 2 : 0);
    if (chars + add > TAGS_MAX_CHARS) break;
    out.push(t); chars += add;
  }
  return out;
}

export const joinTags = (tags: string[]) => tags.join(", ");
export const splitTags = (v: string | null | undefined) => (v ? cleanTags(v) : []);

/** Gemini chaqiruvidan oldin (hisob tranzaksiyasi ichida): kalitlar va faol kanal yo'nalishi. */
export async function tagsPrep() {
  const ch = await activeChannelId();
  const ctx = ch ? parseContext(await readProfile(ch)) : null;
  return { keys: await getGeminiKeys(), channel: ctx ? { title: ctx.channel.title, niche: ctx.niche, audience: ctx.audience } : null };
}

/** Mavzu (va bo'lsa matni) bo'yicha YouTube teglari - Gemini, tranzaksiyadan tashqarida. */
export async function generateTags(v: { topic?: string; notes?: string; title?: string; script?: string }, prep: Awaited<ReturnType<typeof tagsPrep>>): Promise<string[]> {
  const topic = (v.title || v.topic || "").trim();
  if (!topic) throw new Error("Avval mavzu yoki title kiriting.");
  if (!prep.keys.keys.length) throw new Error("Gemini API kaliti kiritilmagan (Sozlamalar → AI va promptlar).");
  const prompt =
    `Write ${GEN_COUNT} YouTube tags for this video so the right viewers find it in search and suggested videos.\n` +
    `Rules: English, lowercase unless a proper noun, no # signs, no quotes. Mix: 2-3 broad tags for the subject, the rest specific long-tail ` +
    `phrases people really search for (2-4 words). No channel name, no clickbait, nothing unrelated. All tags together under 450 characters.\n\n` +
    (prep.channel ? `Channel: ${prep.channel.title}${prep.channel.niche ? ` (niche: ${prep.channel.niche})` : ""}${prep.channel.audience ? `\nAudience: ${prep.channel.audience}` : ""}\n` : "") +
    `Video topic: ${topic}\n` +
    (v.topic && v.title && v.topic !== v.title ? `Subject: ${v.topic}\n` : "") +
    (v.notes?.trim() ? `Notes: ${v.notes.trim().slice(0, 1500)}\n` : "") +
    (v.script?.trim() ? `Narration (start): ${v.script.trim().slice(0, 2000)}\n` : "");
  const { data } = await geminiGenerate({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.4, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 },
      responseSchema: { type: "OBJECT", properties: { tags: { type: "ARRAY", items: { type: "STRING" } } }, required: ["tags"] },
    },
  }, { keys: prep.keys, timeoutMs: 45_000 });
  const tags = cleanTags(responseJson<{ tags?: string[] }>(data).tags ?? []);
  if (!tags.length) throw new Error("Gemini teg qaytarmadi — qayta urinib ko'ring.");
  return tags;
}
