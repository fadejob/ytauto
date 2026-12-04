/**
 * Server, baza va tarmoq xatolarini foydalanuvchiga tushunarli o'zbekcha xabarga aylantiradi
 * ("write CONNECT_TIMEOUT ...", "fetch failed" kabi xom matnlar o'rniga). Ilovadagi ErrorText (C#) bilan bir xil ma'nolar.
 * Tanish bo'lmagan xatoda asl xabarning birinchi qatori qaytadi.
 */

// Bot serverda (Vercel) ishlaydi: tarmoq xatosi foydalanuvchi internetida emas, server bilan baza/tashqi API orasida.
const NET = "server tarmog'ida vaqtincha uzilish, birozdan keyin qayta urinib ko'ring";

/** SQLSTATE (PostgreSQL) bo'yicha. */
const SQL_STATE: Record<string, string> = {
  "28P01": "Bazaga kirish rad etildi: ulanish ma'lumotlari noto'g'ri yoki eskirgan.",
  "28000": "Bazaga kirish rad etildi: ulanish ma'lumotlari noto'g'ri yoki eskirgan.",
  "53300": "Bazada bo'sh ulanish qolmagan (limit to'lgan) — birozdan keyin qayta urinib ko'ring.",
  "57P01": "Baza serveri vaqtincha ishlamayapti (qayta ishga tushmoqda) — birozdan keyin qayta urinib ko'ring.",
  "57P02": "Baza serveri vaqtincha ishlamayapti (qayta ishga tushmoqda) — birozdan keyin qayta urinib ko'ring.",
  "57P03": "Baza serveri vaqtincha ishlamayapti (qayta ishga tushmoqda) — birozdan keyin qayta urinib ko'ring.",
  "57014": "Baza so'rovi vaqt limitidan oshib bekor qilindi — qayta urinib ko'ring.",
  "42501": "Bu amalga ruxsat yo'q: hisob huquqlari yetarli emas.",
  "42P01": "Baza tuzilmasi eski: «npm run db:migrate» bajarilishi kerak.",
  "42703": "Baza tuzilmasi eski: «npm run db:migrate» bajarilishi kerak.",
  "23505": "Bunday yozuv allaqachon bor.",
  "23503": "Bog'liq yozuv topilmadi (o'chirilgan bo'lishi mumkin) — sahifani yangilang.",
  "22P02": "Noto'g'ri qiymat yuborildi.",
};

/** Tarmoq/ulanish kodlari: postgres.js (CONNECT_TIMEOUT, CONNECTION_*) va Node (E*). */
const NET_CODE: Record<string, string> = {
  CONNECT_TIMEOUT: `Bazaga (Supabase) ulanib bo'lmadi: ulanish vaqti tugadi — ${NET}.`,
  CONNECTION_CLOSED: `Baza (Supabase) bilan aloqa uzildi — qayta urinib ko'ring.`,
  CONNECTION_ENDED: `Baza (Supabase) bilan aloqa uzildi — qayta urinib ko'ring.`,
  CONNECTION_DESTROYED: `Baza (Supabase) bilan aloqa uzildi — qayta urinib ko'ring.`,
  ECONNREFUSED: "Server ulanishni rad etdi: server ishlamayapti yoki port yopiq.",
  ECONNRESET: `Server bilan aloqa uzildi — ${NET}.`,
  EPIPE: `Server bilan aloqa uzildi — ${NET}.`,
  ETIMEDOUT: `Serverga ulanish vaqti tugadi — ${NET}.`,
  UND_ERR_CONNECT_TIMEOUT: `Serverga ulanish vaqti tugadi — ${NET}.`,
  UND_ERR_HEADERS_TIMEOUT: "Server javob bermadi: kutish vaqti tugadi.",
  UND_ERR_SOCKET: `Server bilan aloqa uzildi — ${NET}.`,
  ENOTFOUND: "Server manzili topilmadi (DNS javob bermadi).",
  EAI_AGAIN: "Server manzili topilmadi (DNS javob bermadi).",
  ENETUNREACH: "Tarmoqqa ulanib bo'lmadi.",
  EHOSTUNREACH: "Tarmoqqa ulanib bo'lmadi.",
};

/** Vaqtinchalik xatolar (qayta urinish mantiqli) - HTTP 503 bilan qaytadi. */
const TRANSIENT = new Set(["53300", "57P01", "57P02", "57P03", "57014", ...Object.keys(NET_CODE)]);

type Coded = { code?: unknown; errno?: unknown; cause?: unknown; name?: unknown; message?: unknown };

function codeOf(e: unknown): string | undefined {
  const c = (e as Coded | null)?.code;
  return typeof c === "string" ? c : undefined;
}

function firstLine(s: string): string {
  return s.split(/\r?\n/)[0].trim();
}

/** HTTP holat kodi bo'yicha (tashqi API yoki o'z serverimiz javobi). */
export function describeHttpStatus(status: number): string {
  if (status === 400) return "Server so'rovni qabul qilmadi (400): yuborilgan ma'lumot noto'g'ri.";
  if (status === 401 || status === 403) return `Server ruxsat bermadi (${status}): kalit yoki token yaroqsiz yoki muddati o'tgan.`;
  if (status === 404) return "Server manzili topilmadi (404).";
  if (status === 408 || status === 504) return `Server javob bermadi (${status}): kutish vaqti tugadi — qayta urinib ko'ring.`;
  if (status === 413) return "Yuborilgan fayl yoki ma'lumot juda katta (413).";
  if (status === 429) return "So'rovlar limitiga yetildi (429) — birozdan keyin qayta urinib ko'ring.";
  if (status >= 500) return `Server ichki xatosi (${status}): muammo server tomonda — birozdan keyin qayta urinib ko'ring.`;
  return `Server ${status} javob qaytardi.`;
}

/** Xatoning qisqa, aniq tavsifi (bitta qator). `cause` zanjiri ham ko'rib chiqiladi. */
export function describeError(e: unknown): string {
  for (let x: unknown = e, depth = 0; x && depth < 5; x = (x as Coded).cause, depth++) {
    const code = codeOf(x);
    if (code && SQL_STATE[code]) return SQL_STATE[code];
    if (code && NET_CODE[code]) return NET_CODE[code];
    const name = (x as Coded).name;
    if (name === "TimeoutError") return "Server javob bermadi: kutish vaqti tugadi — qayta urinib ko'ring.";
    const msg = typeof (x as Coded).message === "string" ? ((x as Coded).message as string) : "";
    if (/timeout exceeded when trying to connect|connection timeout/i.test(msg)) return NET_CODE.CONNECT_TIMEOUT;
    if (/connection terminated/i.test(msg)) return NET_CODE.CONNECTION_CLOSED;
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/^fetch failed$/i.test(msg)) return `Tashqi serverga ulanib bo'lmadi — ${NET}.`;
  return firstLine(msg) || "Noma'lum xato.";
}

/** Vaqtinchalik xato (tarmoq, baza band/qayta ishga tushmoqda) - foydalanuvchi qayta urinsa o'tishi mumkin. */
export function isTransientError(e: unknown): boolean {
  for (let x: unknown = e, depth = 0; x && depth < 5; x = (x as Coded).cause, depth++) {
    const code = codeOf(x);
    if (code && TRANSIENT.has(code)) return true;
    if ((x as Coded).name === "TimeoutError") return true;
  }
  const msg = e instanceof Error ? e.message : String(e);
  return /^fetch failed$|timeout exceeded when trying to connect|connection terminated/i.test(msg);
}
