/**
 * Video xarajati: desktop worker har video uchun yozgan sarf (jobs.cost_json: tokenlar, CPU/RAM, vaqt) → dollar.
 * Hisob AI'siz, faqat shu fayldagi narx jadvali bo'yicha. Narx o'zgarsa shu yerni yangilang - eski videolar ham qayta hisoblanadi.
 *
 *  - Claude: Anthropic API ro'yxat narxi (1M token). Claude Code keshga 1 soatlik yozadi: kesh yozish = 2 × kirish narxi.
 *  - Gemini: Google AI Studio to'lovli (Standard) tarif narxi. Fikrlash tokenlari chiqish narxida. Gemma - bepul.
 *    Bepul kalitlarda haqiqatda to'lanmaydi - bu "bozor narxi bo'yicha qancha turardi" degani.
 *  - Server: kompyuter resurslari Contabo Cloud VPS narxiga solishtiriladi. OpenFilm va VoiceStudio bepul dasturlar - ularning
 *    CPU/RAM sarfi (render, ovoz) shu server qismiga kiradi.
 */

export const PRICES_AS_OF = "2026-12-01";

/** 1M token narxi, USD. */
type TokenPrice = { input: number; output: number; cacheRead: number; cacheWrite: number };

const claude = (input: number, output: number, cacheRead = input * 0.1): TokenPrice => ({ input, output, cacheRead, cacheWrite: input * 2 });

/** Claude: id prefiksi bo'yicha (eng uzun mos keluvchi tanlanadi). Manba: Anthropic narx jadvali (2026-11). */
const CLAUDE: Record<string, TokenPrice> = {
  "claude-fable-5-2": claude(8, 40, 0.2),
  "claude-mythos-5-2": claude(8, 40, 0.2),
  "claude-fable-5-1": claude(10, 50),
  "claude-mythos-5-1": claude(10, 50),
  "claude-fable-5": claude(10, 50),
  "claude-opus-5-5": claude(4, 20, 0.2),
  "claude-opus-5": claude(5, 25),
  "claude-opus-4-8": claude(5, 25),
  "claude-opus-4-7": claude(5, 25),
  "claude-opus-4-6": claude(5, 25),
  "claude-sonnet-5-5": claude(2, 10, 0.1),
  "claude-sonnet-5": claude(2, 10),
  "claude-sonnet-4-6": claude(3, 15),
  "claude-haiku-5-5": claude(0.1, 0.5),
  "claude-haiku-4-5": claude(1, 5),
  // Claude Code taxalluslari ("--model opus") - joriy avlod.
  "fable": claude(8, 40, 0.2),
  "opus": claude(4, 20, 0.2),
  "sonnet": claude(2, 10, 0.1),
  "haiku": claude(0.1, 0.5),
};
const CLAUDE_FALLBACK = "claude-sonnet-5-5";

const gem = (input: number, output: number, cacheRead: number): TokenPrice => ({ input, output, cacheRead, cacheWrite: 0 });

/** Gemini: API id prefiksi bo'yicha. Manba: Google AI Studio narxlari (Standard tarif, ≤200k kontekst, 2026-12). */
const GEMINI: Record<string, TokenPrice> = {
  "gemini-4-carbon": gem(2, 10, 0.1),
  "gemini-4-argon": gem(2, 10, 0.1),
  "gemini-4-neon": gem(3, 15, 0.15),
  "gemini-4-hydrogen": gem(1.5, 7.5, 0.075),
  "gemini-3.8-flash": gem(0.75, 3.75, 0.075),
  "gemini-3.6-flash": gem(0.75, 3.75, 0.075),
  "gemini-3.5-flash-lite": gem(0.3, 2.5, 0.03),
  "gemini-3.1-pro": gem(2, 12, 0.2),
  "gemini-3.1-flash-lite": gem(0.25, 1.5, 0.025),
  "gemini-3-flash": gem(0.5, 3, 0.05),
  "gemini-2.5-pro": gem(1.25, 10, 0.125),
  "gemini-2.5-flash-lite": gem(0.1, 0.4, 0.01),
  "gemini-2.5-flash": gem(0.3, 2.5, 0.03),
  "gemma": gem(0, 0, 0), // Gemma modellari Gemini API'da bepul
};
const GEMINI_FALLBACK = "gemini-3.8-flash";

/**
 * Server: Contabo Cloud VPS 8 (8 vCPU, 24 GB RAM) - €11.20/oy (24 oylik shartnoma narxi), €1 = $1.10.
 * Oyning yarmi CPU'ga, yarmi RAM'ga: 1 vCPU·soat va 1 GB·soat narxi shundan. Video sarfi (CPU soniya, RAM GB·soniya) shu narxda.
 */
export const SERVER = {
  plan: "Contabo Cloud VPS 8", vcpu: 8, ramGb: 24, eurPerMonth: 11.2, usdPerEur: 1.1, hoursPerMonth: 730,
} as const;
const serverUsdMonth = SERVER.eurPerMonth * SERVER.usdPerEur;
export const CPU_USD_PER_VCPU_HOUR = serverUsdMonth / 2 / SERVER.vcpu / SERVER.hoursPerMonth;
export const RAM_USD_PER_GB_HOUR = serverUsdMonth / 2 / SERVER.ramGb / SERVER.hoursPerMonth;

// ------------------------------------------------------------------ desktop yozadigan sarf (app: YtAuto.Core.Pipeline.JobUsage)
export type TokenUsage = { input: number; output: number; cacheRead: number; cacheWrite: number; calls: number };
export type JobUsage = {
  claude?: Record<string, TokenUsage>; gemini?: Record<string, TokenUsage>; claudeReportedUsd?: number;
  cpuSeconds?: number; ramGbSeconds?: number; peakRamMb?: number; wallSeconds?: number; runs?: number;
  machine?: string; machineCores?: number; machineRamGb?: number; firstStartedAtUtc?: string; lastFinishedAtUtc?: string;
};

// ------------------------------------------------------------------ natija
export type ModelCost = { model: string; usd: number; tokens: number; input: number; output: number; cached: number; calls: number; priced: string; guessed: boolean };
export type VideoCost = {
  id: number; title: string; status: number;
  startedAt: string | null; finishedAt: string | null; wallSec: number; runs: number;
  total: number;
  claude: { usd: number; tokens: number; models: ModelCost[] };
  gemini: { usd: number; tokens: number; models: ModelCost[] };
  server: { usd: number; cpuSec: number; ramGbHours: number; peakRamMb: number; machine: string | null; measured: boolean };
};
export type CostsResponse = {
  videos: VideoCost[];
  pricing: { asOf: string; server: string; cpuPerVcpuHour: number; ramPerGbHour: number };
};

const norm = (m: string) => m.trim().toLowerCase().replace(/^models\//, "").replace(/\[[^\]]*\]$/, "");

function lookup(table: Record<string, TokenPrice>, model: string, fallback: string): { key: string; price: TokenPrice; guessed: boolean } {
  const id = norm(model);
  const key = Object.keys(table).filter((k) => id === k || id.startsWith(k + "-") || id.startsWith(k + "@")).sort((a, b) => b.length - a.length)[0];
  return key ? { key, price: table[key], guessed: false } : { key: fallback, price: table[fallback], guessed: true };
}

function priceModels(map: Record<string, TokenUsage> | undefined, table: Record<string, TokenPrice>, fallback: string) {
  const models: ModelCost[] = Object.entries(map ?? {}).map(([model, u]) => {
    const { key, price, guessed } = lookup(table, model, fallback);
    const usd = (u.input * price.input + u.output * price.output + u.cacheRead * price.cacheRead + u.cacheWrite * price.cacheWrite) / 1e6;
    return {
      model, usd, tokens: u.input + u.output + u.cacheRead + u.cacheWrite, input: u.input + u.cacheWrite, output: u.output, cached: u.cacheRead,
      calls: u.calls, priced: key, guessed,
    };
  }).sort((a, b) => b.usd - a.usd);
  return { usd: models.reduce((a, m) => a + m.usd, 0), tokens: models.reduce((a, m) => a + m.tokens, 0), models };
}

/** Bitta video: sarf → dollar (Claude + Gemini + server). */
export function priceVideo(v: { id: number; title: string; status: number }, u: JobUsage): VideoCost {
  const c = priceModels(u.claude, CLAUDE, CLAUDE_FALLBACK);
  const g = priceModels(u.gemini, GEMINI, GEMINI_FALLBACK);
  const cpuSec = u.cpuSeconds ?? 0, ramGbSec = u.ramGbSeconds ?? 0;
  const serverUsd = (cpuSec / 3600) * CPU_USD_PER_VCPU_HOUR + (ramGbSec / 3600) * RAM_USD_PER_GB_HOUR;
  return {
    ...v,
    startedAt: u.firstStartedAtUtc ?? null, finishedAt: u.lastFinishedAtUtc ?? null, wallSec: u.wallSeconds ?? 0, runs: u.runs ?? 0,
    total: c.usd + g.usd + serverUsd,
    claude: c, gemini: g,
    server: { usd: serverUsd, cpuSec, ramGbHours: ramGbSec / 3600, peakRamMb: u.peakRamMb ?? 0, machine: u.machine ?? null, measured: cpuSec > 0 || ramGbSec > 0 },
  };
}

export const pricingInfo = (): CostsResponse["pricing"] => ({
  asOf: PRICES_AS_OF, server: `${SERVER.plan} (${SERVER.vcpu} vCPU, ${SERVER.ramGb} GB RAM, €${SERVER.eurPerMonth.toFixed(2)}/oy)`,
  cpuPerVcpuHour: CPU_USD_PER_VCPU_HOUR, ramPerGbHour: RAM_USD_PER_GB_HOUR,
});
