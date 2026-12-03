import "server-only";
import { after } from "next/server";
import { currentAccountId, isGuest, scopedChannel } from "../db";
import { isDemo } from "../demo";
import { applyAction } from "../topics";
import type { ActionResult, ChannelState } from "../types";
import { youtubeCredentials } from "../youtube";
import { analyzeChannel } from "./analyze";
import { demoChannelState, demoChannelAction } from "./demo";
import { audienceRunning, readAudience, runAudience, startAudience } from "./audience";
import { getSuggestion, listSuggestions, parseContext, readBlocks, readProfile, setEnabled, setSuggestionStatus } from "./store";

const RUNNING_TTL_MS = 10 * 60_000;

/**
 * Kanal uslubi tahlili fonda (after). FAQAT foydalanuvchi «Kanalni o'rganish» / «Qayta tahlil» ni bosganda - bot ochilganda,
 * kanal ulanganda yoki cron'da avtomatik ishlamaydi. Hisob konteksti ichida chaqiriladi.
 */
function runInBackground() {
  // Kanal MCP'sida (yoki boshqa kanal-bog'langan kontekstda) aynan o'sha kanal tahlil qilinadi.
  const accountId = currentAccountId(), guest = isGuest(), channel = scopedChannel();
  after(async () => {
    try { await analyzeChannel(accountId, { force: true, guest, channel }); }
    catch (e) { console.error("[channel] fon ishi:", e instanceof Error ? e.message : e); }
  });
}

export async function getChannelState(): Promise<ChannelState> {
  if (isDemo()) return demoChannelState();
  // Faol kanal bo'yicha (kanal Sozlamalar → YouTube'da almashtiriladi). Bu yerda hech narsa avtomatik ishga tushirilmaydi.
  const creds = await youtubeCredentials();
  const ch = creds?.channelId ?? "";
  const [p, blocks, suggestions, audience] = await Promise.all([
    ch ? readProfile(ch) : null, ch ? readBlocks(ch) : null, ch ? listSuggestions(ch) : [], readAudience(ch),
  ]);
  const context = parseContext(p);
  const running = p?.status === "running" && Date.now() - (p.started_at_utc?.getTime() ?? 0) < RUNNING_TTL_MS;
  return {
    connected: !!creds, channelTitle: context?.channel.title || p?.channel_title || creds?.channelTitle || "",
    status: running ? "running" : !p ? "none" : p.status === "running" ? "idle" : p.status,
    error: p?.status === "failed" ? p.error : null, enabled: p?.enabled !== false,
    analyzedAt: p?.analyzed_at_utc?.toISOString() ?? null, startedAt: p?.started_at_utc?.toISOString() ?? null,
    context, blocks: blocks ? { script: blocks.script, montage: blocks.montage, voiceProfile: blocks.voiceProfile } : null,
    suggestions, suggestionsPending: audienceRunning(audience), audience,
  };
}

/** accept + jobId: mavzuni foydalanuvchi «Yangi video» oynasida o'zi tasdiqlab yaratgan - g'oya faqat shu videoga bog'lanadi. */
export type ChannelActionInput = { action: "analyze" } | { action: "audience" } | { action: "toggle"; enabled: boolean } | { action: "accept"; id: number; jobId?: number } | { action: "dismiss"; id: number };

export async function channelAction(a: ChannelActionInput): Promise<ActionResult> {
  if (isDemo()) return demoChannelAction(a);
  switch (a.action) {
    case "analyze": {
      const creds = await youtubeCredentials();
      if (!creds) return { ok: false, message: "Avval Sozlamalar → YouTube'da kanalni ulang." };
      const p = await readProfile(creds.channelId);
      if (p?.status === "running" && Date.now() - (p.started_at_utc?.getTime() ?? 0) < RUNNING_TTL_MS) return { ok: false, message: "Kanal hozir tahlil qilinmoqda — biroz kuting." };
      runInBackground();
      return { ok: true, message: "Tahlil boshlandi: oxirgi 3 video ko'rib chiqiladi (1–3 daqiqa)." };
    }
    case "audience": {
      const creds = await youtubeCredentials();
      if (!creds) return { ok: false, message: "Avval Sozlamalar → YouTube'da kanalni ulang." };
      if (!(await startAudience(creds.channelId))) return { ok: false, message: "Auditoriya hozir o'rganilmoqda — biroz kuting." };
      const accountId = currentAccountId(), guest = isGuest(), ch = creds.channelId;
      after(() => runAudience(accountId, ch, { guest }));
      return { ok: true, message: "Auditoriya o'rganilmoqda: eng ko'p layk va izoh olgan videolar ko'rib chiqiladi (2–4 daqiqa)." };
    }
    case "toggle": {
      const creds = await youtubeCredentials();
      if (!creds) return { ok: false, message: "Avval Sozlamalar → YouTube'da kanalni ulang." };
      await setEnabled(creds.channelId, !!a.enabled);
    }
      return { ok: true, message: a.enabled ? "Kanal konteksti promptlarga qo'shiladi." : "Kanal konteksti promptlarga qo'shilmaydi (tahlil saqlanib qoladi)." };
    case "accept": {
      const s = await getSuggestion(Number(a.id));
      if (!s || s.status !== "new") return { ok: false, message: "Tavsiya topilmadi yoki allaqachon ko'rib chiqilgan." };
      if ("jobId" in a && a.jobId !== undefined) {
        // 0 - video yaratilgan, lekin raqami javobdan olinmadi: g'oya baribir «qo'shildi», faqat videoga bog'lanmaydi.
        const job = Number(a.jobId);
        await setSuggestionStatus(s.id, "accepted", job > 0 ? job : undefined);
        return { ok: true, message: "G'oya navbatga qo'shildi." };
      }
      // Hook tavsiya bilan keladi (eski tavsiyalarda yo'q bo'lsa - mavzuni qo'lda, o'z savolingiz bilan qo'shing).
      const r = await applyAction({ type: "create_topics", topics: [{ topic: s.topic, notes: s.notes, hook: s.hook }] });
      if (r.ok) await setSuggestionStatus(s.id, "accepted", Number(/#(\d+)/.exec(r.message)?.[1]) || undefined);
      return r;
    }
    case "dismiss":
      await setSuggestionStatus(Number(a.id), "dismissed");
      return { ok: true, message: "Tavsiya rad etildi — shunga o'xshashlari qayta taklif qilinmaydi." };
  }
}
