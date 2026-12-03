import "server-only";
import type { ActionResult, AudienceInsights, ChannelContext, ChannelState, Suggestion, VideoInsight } from "../types";
import { montageBlock, scriptBlock } from "./text";

/** DEMO_MODE: «Kanal» sahifasi dizaynini bazasiz ko'rish uchun namunaviy kanal xotirasi. */
const vid = (i: number, title: string, views: number, source: VideoInsight["source"] = "video"): VideoInsight => ({
  videoId: `demo${i}`, title, publishedAt: new Date(Date.now() - i * 3 * 86400_000).toISOString(), durationSec: 420 + i * 35, views, likes: Math.round(views / 22), comments: Math.round(views / 180), isShort: false, source,
  summary: "A narrated 2D explainer that breaks one engineering idea into a story with a concrete everyday example.",
  script: {
    hook: i === 1 ? "You pressed PAY twice. Why were you only charged once?" : "Every app you use hides this one trick.",
    structure: "Hook question → everyday scenario → the naive approach fails → the real mechanism in 3 steps → recap → CTA",
    tone: "Confident, friendly, slightly playful", pacing: "Fast, ~165 wpm, short sentences", cta: "Subscribe for one engineering idea a week",
    transcriptExcerpt: "You pressed PAY twice. Your bank only charged you once. That's not luck — it's a design decision called idempotency...",
  },
  voice: { gender: "male", style: "Calm tech explainer", pace: "fast", energy: "medium-high" },
  montage: { visualStyle: "Flat 2D motion graphics, dark navy background, neon accent colours", editingPace: "New visual every 2-3 seconds", onScreenText: "Bold keyword callouts, code snippets", transitions: "Quick slide and zoom", music: "Low lo-fi beat under narration" },
  subtitles: { present: true, style: "Burned-in, bottom centre, word-by-word yellow highlight" },
});

function demoContext(): ChannelContext {
  const c: ChannelContext = {
    channel: { id: "UCdemo", title: "Fadejob", description: "Full-stack engineering ideas explained with simple animations.", subscribers: 1240, videoCount: 38, url: "https://www.youtube.com/@fadejob" },
    summary: "Short animated explainers about software engineering concepts that hide behind everyday apps, aimed at junior developers and curious users.",
    niche: "Software engineering explainers", audience: "Junior developers and tech-curious viewers, 18–34",
    tone: "Confident, friendly, slightly playful",
    titlePatterns: ["Question about an everyday app moment (\"What happens if…?\")", "\"X Explained in N Minutes\"", "Bold claim + concept name"],
    recurringTopics: ["Payments and reliability", "Databases", "Web performance", "System design"],
    scriptGuidelines: ["Open with an everyday moment framed as a question", "Explain the naive solution first, then why it fails", "Use one running example from start to end", "Keep sentences short; ~165 wpm", "End with a one-line recap and a soft CTA"],
    montageGuidelines: ["Flat 2D motion graphics on dark navy", "Change the visual every 2–3 seconds", "Show the key term as a bold on-screen callout", "Use simple code snippets, never full files"],
    subtitleGuidelines: ["Burned-in, bottom centre", "Word-by-word highlight in yellow"],
    voice: { gender: "male", style: "Calm tech explainer", pace: "fast", recommendedProfile: "MOSS erkak" },
    doList: ["Concrete numbers and real app examples", "One idea per video"], avoidList: ["Long intros", "Jargon without an analogy"],
    videos: [vid(1, "Double Click Pay? Idempotency Prevents Duplicate Charges", 5400), vid(2, "How Your Phone Knows Where You Are", 3100), vid(3, "Why Databases Need Indexes", 1900, "metadata")],
    recentTitles: ["Double Click Pay? Idempotency Prevents Duplicate Charges", "How Your Phone Knows Where You Are", "Why Databases Need Indexes", "Caching Explained in 5 Minutes"],
  };
  return c;
}

function demoAudience(at: number): AudienceInsights {
  return {
    analyzedAt: new Date(at).toISOString(), videosScanned: 38,
    conclusions: [
      "Kundalik ilova lahzasidan boshlangan videolar o'rtacha 2,4 barobar ko'p layk oladi (to'lov videosi: 5,4K ko'rish, 245 layk).",
      "Eng ko'p izoh «menda ham shunday bo'lgan» tajribalaridan keladi — tomoshabin o'z hikoyasini yozadi.",
      "7–9 daqiqalik videolar 4 daqiqaliklardan yaxshiroq faollik oladi: auditoriya chuqur tushuntirishni kutadi.",
      "Muqovada bitta katta savol va hayratlangan yuz bo'lgan videolar 3 tadan 2 tasida eng yuqori natija.",
    ],
    audience: "18–34 yoshli boshlovchi dasturchilar va texnologiyaga qiziquvchilar: kundalik ilovalar ortidagi mexanizmni tushunmoqchi.",
    wants: ["To'lov, bank va xavfsizlik mavzularining davomi", "Har videoda bitta real ilova misoli", "«Nima bo'ladi agar…?» formatidagi savol-sarlavhalar", "Kod parchasi bilan qisqa amaliy qism"],
    avoid: ["Umumiy nazariy mavzular (indekslar videosi: eng past faollik 0,9%)", "Uzun kirish — birinchi 10 soniyada savol bo'lmasa ko'rish tushadi"],
    winningTopics: ["Payments & reliability", "Everyday app internals", "Security"],
    designPrompt: "YouTube thumbnail, 16:9, flat 2D illustration on a deep navy (#0B1B3A) background. Left third: a large smartphone showing a familiar app screen (payment button, map pin) with a bright neon accent glow (#22D3EE). Right two thirds: a 3-4 word question in heavy rounded sans-serif (ExtraBold), all caps, white with the key word in yellow (#FACC15), thick dark outline, occupying 40% of the frame. One simple icon (red warning triangle or double arrow) pointing at the phone. High contrast, no small text, no stock photos, no clutter, readable at 120px wide.",
    designNotes: ["To'q ko'k fon + bitta neon rang", "3–4 so'zli savol, kalit so'z sariq", "Chapda tanish ilova ekrani bo'lgan telefon", "Mayda matn va stok rasm yo'q"],
    topVideos: [
      { videoId: "demo1", title: "Double Click Pay? Idempotency Prevents Duplicate Charges", publishedAt: new Date(at - 3 * 86400_000).toISOString(), durationSec: 455, views: 5400, likes: 245, comments: 61, isShort: false, engagement: 5.67, source: "video",
        topic: "To'lov tugmasini ikki marta bosganda nega pul bir marta yechiladi", whyItWorked: "Hamma boshidan o'tkazgan qo'rquvli lahza bilan boshlanadi va javobni oddiy misolda beradi; izohlarda tomoshabinlar o'z tajribasini yozgan.",
        titleFormula: "Everyday action question + technical concept name", hook: "You pressed PAY twice. Why were you only charged once?",
        thumbnail: "Phone with a glowing PAY button on navy background, big yellow 'PAID TWICE?' text, red warning icon", visualStyle: "Flat 2D motion graphics, neon accents, new visual every 2-3 s",
        commentThemes: ["«Menda ham shunday bo'lgan» hikoyalari", "Retry va timeout haqida savollar", "Bank ilovalari haqida video so'rovi"] },
    ],
    ideas: [
      { title: "Why Your Bank App Logs You Out So Fast", topic: "Why banking apps end sessions so quickly", notes: "Session tokens, timeouts and the attacks they prevent, with one bank app example.", hook: "Why does your bank app kick you out after two minutes?", reason: "Izohlarda bank ilovalari haqida video so'ralgan va xavfsizlik mavzusi eng faol.", thumbnailPrompt: "Navy background, phone showing a 'Session expired' screen, big yellow 'KICKED OUT?' text, red lock icon." },
      { title: "What Happens When You Tap 'Pay' With No Internet?", topic: "Offline payments: what really happens", notes: "Queued requests, retries and idempotency keys when the connection drops mid-payment.", hook: "You tapped pay and lost signal. Did the money leave?", reason: "Eng ko'p layk olgan to'lov videosining bevosita davomi.", thumbnailPrompt: "Navy background, phone with a spinning loader and no-signal icon, big yellow 'MONEY GONE?' text." },
    ],
  };
}

const g = globalThis as unknown as { __ytautoDemoChannel?: { enabled: boolean; startedAt: number | null; audienceAt: number | null; suggestions: Suggestion[] } };
const st = () => (g.__ytautoDemoChannel ??= {
  enabled: true, startedAt: null, audienceAt: null,
  suggestions: [
    { id: 1, forDate: new Date().toISOString().slice(0, 10), topic: "What Happens When You Press Refresh During a Payment?", notes: "Follow one payment request through retries, timeouts and idempotency keys.", hook: "You hit refresh while paying. Did you just pay twice?", reason: "Eng ko'p ko'rilgan to'lov videosining davomi — auditoriya shu mavzuni yaxshi qabul qilgan.", status: "new" },
    { id: 2, forDate: new Date().toISOString().slice(0, 10), topic: "Why Your Food Delivery App Knows You're Hungry", notes: "Event streams and recommendation basics with a delivery app example.", hook: "How does your delivery app know you're hungry before you do?", reason: "Kundalik ilova misoli bilan boshlash kanal formulasiga mos.", status: "new" },
    { id: 3, forDate: new Date().toISOString().slice(0, 10), topic: "Rate Limiting Explained With a Nightclub Bouncer", notes: "Token bucket vs fixed window, one analogy end to end.", hook: "Why does a website suddenly say: slow down, try again later?", reason: "Tizim dizayni mavzusi, bitta o'xshatish bilan — kanal uslubi.", status: "new" },
  ],
});

export function demoChannelState(): ChannelState {
  const s = st();
  const running = s.startedAt !== null && Date.now() - s.startedAt < 5000;
  const ctx = demoContext();
  return {
    connected: true, channelTitle: ctx.channel.title, status: running ? "running" : "idle", error: null, enabled: s.enabled,
    analyzedAt: new Date(s.startedAt && !running ? s.startedAt + 5000 : Date.now() - 3 * 3600_000).toISOString(), startedAt: s.startedAt ? new Date(s.startedAt).toISOString() : null,
    context: ctx, blocks: { script: scriptBlock(ctx), montage: montageBlock(ctx), voiceProfile: ctx.voice.recommendedProfile },
    suggestions: s.suggestions, suggestionsPending: false,
    audience: s.audienceAt === null
      ? { status: "none", error: null, startedAt: null, insights: null }
      : Date.now() - s.audienceAt < 5000
        ? { status: "running", error: null, startedAt: new Date(s.audienceAt).toISOString(), insights: null }
        : { status: "idle", error: null, startedAt: null, insights: demoAudience(s.audienceAt + 5000) },
  };
}

export function demoChannelAction(a: { action: string; enabled?: boolean; id?: number }): ActionResult {
  const s = st();
  if (a.action === "analyze") { s.startedAt = Date.now(); return { ok: true, message: "Tahlil boshlandi. [demo]" }; }
  if (a.action === "audience") { s.audienceAt = Date.now(); return { ok: true, message: "Auditoriya o'rganilmoqda. [demo]" }; }
  if (a.action === "toggle") { s.enabled = !!a.enabled; return { ok: true, message: s.enabled ? "Kontekst yoqildi. [demo]" : "Kontekst o'chirildi. [demo]" }; }
  const sug = s.suggestions.find((x) => x.id === a.id);
  if (!sug || sug.status !== "new") return { ok: false, message: "Tavsiya topilmadi." };
  sug.status = a.action === "accept" ? "accepted" : "dismissed";
  return { ok: true, message: a.action === "accept" ? `"${sug.topic}" navbatga qo'shildi. [demo]` : "Tavsiya rad etildi. [demo]" };
}
