import { handler } from "@/lib/api";
import { createOverlay, deleteOverlay, listOverlays, prepareOverlayUpload, updateOverlay } from "@/lib/overlays";

/** Faol kanal video bezaklari (overlay). */
export const GET = handler(async () => listOverlays());

/**
 * prepare - rasm uchun bir martalik yuklash havolasi (brauzer faylni to'g'ridan-to'g'ri Storage'ga yuboradi);
 * create - yuklangan rasmni bezak sifatida saqlash; update - nomi, joylashuvi, kattaligi, prompti; delete - butunlay o'chirish.
 */
export const POST = handler(async (req) => {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  switch (b.action) {
    case "prepare": return prepareOverlayUpload({ filename: String(b.filename ?? ""), size: Number(b.size) });
    case "create": return createOverlay(b);
    case "update": return updateOverlay(b);
    case "delete": return deleteOverlay(b);
    default: throw new Error("Noma'lum amal.");
  }
});
