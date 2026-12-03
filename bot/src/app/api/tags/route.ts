import { accountHandler } from "@/lib/api";
import { withAccount } from "@/lib/db";
import { isDemo } from "@/lib/demo";
import { generateTags, tagsPrep } from "@/lib/tags";

/** «Yangi video» oynasidagi «Gemini bilan yaratish»: mavzu bo'yicha YouTube teglari. Gemini chaqiruvi tranzaksiyadan tashqarida. */
export const POST = accountHandler(async (req, viewer) => {
  const b = (await req.json().catch(() => ({}))) as { topic?: string; notes?: string; title?: string; script?: string };
  const v = { topic: String(b.topic ?? ""), notes: String(b.notes ?? ""), title: String(b.title ?? ""), script: String(b.script ?? "") };
  if (isDemo()) {
    if (!(v.title || v.topic).trim()) throw new Error("Avval mavzu yoki title kiriting.");
    return { tags: ["explained", "how it works", (v.title || v.topic).toLowerCase().slice(0, 60), "beginner guide", "science explained"] };
  }
  const prep = await withAccount(viewer.accountId, tagsPrep, { guest: viewer.guest });
  return { tags: await generateTags(v, prep) };
});
