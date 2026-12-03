import { handler } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { isDemo } from "@/lib/demo";
import { buildUsageView, readUsageDocs, type GeminiUsageView } from "@/lib/gemini-usage";

/**
 * Bugungi Gemini sarfi (worker + bot). Har foydalanuvchi o'z kalitlari bo'yicha qolgan limitni ko'radi (keyRows). Model bo'yicha jami
 * (rows) - faqat asosiy hisob egasiga: qo'shimcha foydalanuvchilarning model sarfi u yerga yozilmaydi.
 */
export const GET = handler(async (_req, viewer): Promise<GeminiUsageView> => {
  const cfg = await getConfig();
  const keys = cfg.gemini.apiKeys;
  const view = buildUsageView(isDemo() ? [] : await readUsageDocs(), cfg.gemini, keys.length, Date.now(), keys);
  return viewer.guest ? { ...view, rows: [] } : view;
});
