/** Ochiq sayt (landing, /privacy, /terms) uchun umumiy havolalar va sozlamalar. Matnlar - inglizcha (xalqaro sahifa). */

export const UPDATED = "1 December 2026";

/** Telegram bot havolasi: TELEGRAM_BOT_USERNAME (server env). Bo'lmasa - t.me bosh sahifasi. */
export function botUrl(): string {
  const bot = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  return bot ? `https://t.me/${bot}` : "https://t.me/";
}

/** Aloqa emaili: CONTACT_EMAIL (server env; Google OAuth Branding talab qiladi). */
export function contactEmail(): string | undefined {
  return process.env.CONTACT_EMAIL?.trim() || undefined;
}

/** Portfolio kanallari. TODO: haqiqiy kanal havolalari kelganda `url` larni yangilang. */
export const CHANNELS = [
  { name: "Behind the Billions", handle: "@behindthebillions", niche: "Business & money", img: "/landing/ch-billions.jpg", initials: "BB", color: "#B45309",
    desc: "The stories behind the world's biggest fortunes and brands.", url: "https://www.youtube.com/@behindthebillions" },
  { name: "The Inventive Mind", handle: "@theinventivemind", niche: "Science & inventions", img: "/landing/ch-inventive.jpg", initials: "IM", color: "#0369A1",
    desc: "The people and accidents behind inventions that shaped modern life.", url: "https://www.youtube.com/@theinventivemind" },
  { name: "Life Unscripted", handle: "@lifeunscripted", niche: "Lifestyle & stories", img: "/landing/ch-life.jpg", initials: "LU", color: "#BE185D",
    desc: "Real-life experiments and lessons about living on purpose.", url: "https://www.youtube.com/@lifeunscripted" },
] as const;

export const NAV = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Channels", href: "#channels" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
] as const;
