import "server-only";
import { sql, withAccount } from "./db";
import { isDemo } from "./demo";
import { limitsFor, modelChain, nextPacificMidnight, pacificDay, type ModelLimits } from "./gemini-models";

/**
 * Har model bo'yicha bugungi Gemini sarfi (Tinch okeani sanasi). Ikki yozuv: worker o'z chaqiruvlarini `gemini.usage.worker` ga,
 * bot (AI yordamchi, kanal tahlili) - `gemini.usage.bot` ga yozadi; ikkalasi ham faqat asosiy hisob egasining kalitlari bo'yicha.
 * Google kalit uchun qolgan limitni beradigan API'ni ochmagan, shuning uchun sarf o'zimiz sanaymiz, limitlar - bepul tarif jadvali.
 */
export const USAGE_WORKER = "gemini.usage.worker";
export const USAGE_BOT = "gemini.usage.bot";

export type ModelUsage = {
  model: string; display: string; requests: number; tokens: number; rateLimited: number;
  /** Oxirgi so'rovlar (unix s): daqiqadagi so'rov soni shundan. */
  recent: number[];
  dayLimitedUntil?: string | null; minuteLimitedUntil?: string | null; unavailable?: string; lastUsedUtc?: string | null;
};
/** Bitta kalitning bitta modeldagi bugungi sarfi (worker GeminiKeyModelUsage bilan bir xil). */
export type KeyModelUsage = { display?: string; requests: number; tokens: number; rateLimited: number; limitedUntil?: string | null; perDay?: boolean };
/** Bitta kalitning bugungi sarfi: kalit sha256 boshi (config.ts keyId) bo'yicha. */
export type KeyUsage = { invalid?: string; lastUsedUtc?: string | null; models: Record<string, KeyModelUsage> };
export type UsageDoc = {
  day: string; updatedAtUtc: string; keys: number; chain: string[]; models: Record<string, ModelUsage>;
  /** Kalit id → modellar bo'yicha sarf. Har hisob o'z kalitlari bilan (mehmon ham). */
  perKey?: Record<string, KeyUsage>;
};

const parse = (v: unknown): UsageDoc | null => {
  try { const d = JSON.parse(String(v)) as UsageDoc; return d && typeof d === "object" && d.models ? d : null; } catch { return null; }
};

/** Joriy hisob kontekstida ikkala yozuv (bugungi bo'lmasa - bo'sh). */
export async function readUsageDocs(): Promise<UsageDoc[]> {
  const rows = await sql()`SELECT key, value FROM ytauto.shared_settings WHERE key IN (${USAGE_WORKER}, ${USAGE_BOT})`;
  const today = pacificDay(Date.now());
  return rows.map((r) => parse(r.value)).filter((d): d is UsageDoc => !!d && d.day === today);
}

/** Bugun limiti tugagan modellar (id → qachongacha, ms): router ularni urmaydi. Worker va bot bir xil kalitlardan foydalanadi. */
export function limitedModels(docs: UsageDoc[], now = Date.now()): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of docs) for (const u of Object.values(d.models)) {
    for (const t of [u.dayLimitedUntil, u.minuteLimitedUntil]) {
      const ms = t ? Date.parse(t) : NaN;
      if (ms > now) m.set(u.model.toLowerCase(), Math.max(ms, m.get(u.model.toLowerCase()) ?? 0));
    }
  }
  return m;
}

/** Bugun limitda bo'lgan kalit+model juftliklari ("kalitId|model" → qachongacha, ms): bot worker urgan juftlikni qayta urmaydi. */
export function limitedPairs(docs: UsageDoc[], now = Date.now()): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of docs) for (const [id, k] of Object.entries(d.perKey ?? {})) for (const [model, u] of Object.entries(k.models ?? {})) {
    const ms = u.limitedUntil ? Date.parse(u.limitedUntil) : NaN;
    const pair = `${id}|${model.toLowerCase()}`;
    if (ms > now) m.set(pair, Math.max(ms, m.get(pair) ?? 0));
  }
  return m;
}

export type UsageEvent = {
  model: string; display: string; ok: boolean; tokens?: number; limitedUntil?: number; perDay?: boolean; allKeysLimited?: boolean; unavailable?: string;
  /** Kalit yaroqsiz (401/403) - sabab. */
  invalid?: string;
};

const save = (doc: UsageDoc) => sql()`
  INSERT INTO ytauto.shared_settings(key, value, updated_at_utc) VALUES (${USAGE_BOT}, ${JSON.stringify(doc)}, now())
  ON CONFLICT (account_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at_utc = now()`;

/**
 * Bot chaqiruvi natijasini yozadi (o'z tranzaksiyasida; fon ishlarida ham ishlaydi). Kalit bo'yicha sarf - har hisobga (mehmon ham,
 * o'z kalitlari); model bo'yicha jami - faqat asosiy hisob egasiga. Demo - yozilmaydi. Xato - jim.
 */
export async function recordBotUsage(account: { id: string; guest: boolean } | null, keyId: string, keys: number, chain: string[], ev: UsageEvent): Promise<void> {
  if (!account || isDemo()) return;
  try {
    await withAccount(account.id, async () => {
      const [row] = await sql()`SELECT value FROM ytauto.shared_settings WHERE key = ${USAGE_BOT}`;
      const now = Date.now(), today = pacificDay(now);
      let doc = parse(row?.value);
      if (!doc || doc.day !== today) doc = { day: today, updatedAtUtc: "", keys, chain, models: {} };
      doc.keys = keys; doc.chain = chain; doc.updatedAtUtc = new Date(now).toISOString();
      const k = ((doc.perKey ??= {})[keyId] ??= { models: {} });
      if (ev.invalid) k.invalid = ev.invalid.slice(0, 200);
      else {
        const km = (k.models[ev.model] ??= { requests: 0, tokens: 0, rateLimited: 0 });
        km.display = ev.display || km.display;
        if (ev.ok) { km.requests++; km.tokens += ev.tokens ?? 0; km.limitedUntil = null; km.perDay = false; k.lastUsedUtc = new Date(now).toISOString(); k.invalid = ""; }
        else if (ev.limitedUntil) { km.rateLimited++; km.limitedUntil = new Date(ev.limitedUntil).toISOString(); km.perDay = !!ev.perDay; }
      }
      if (account.guest || ev.invalid) { await save(doc); return; }
      const u = (doc.models[ev.model] ??= { model: ev.model, display: ev.display, requests: 0, tokens: 0, rateLimited: 0, recent: [] });
      u.display = ev.display || u.display;
      u.recent = (u.recent ?? []).filter((t) => t >= now / 1000 - 60);
      if (ev.ok) {
        u.requests++; u.tokens += ev.tokens ?? 0; u.recent.push(Math.floor(now / 1000)); u.lastUsedUtc = new Date(now).toISOString();
        u.unavailable = ""; u.minuteLimitedUntil = null;
      } else if (ev.limitedUntil) {
        u.rateLimited++;
        if (ev.allKeysLimited) {
          const until = new Date(ev.limitedUntil).toISOString();
          if (ev.perDay || ev.limitedUntil - now > 10 * 60_000) u.dayLimitedUntil = until; else u.minuteLimitedUntil = until;
        }
      } else if (ev.unavailable) u.unavailable = ev.unavailable;
      await save(doc);
    }, { guest: account.guest });
  } catch (e) {
    console.warn("[gemini] sarf yozilmadi:", e instanceof Error ? e.message : e);
  }
}

export type ModelLimitRow = {
  model: string; display: string; primary: boolean;
  /** Bitta kalit uchun bepul tarif limiti (jadvalda bo'lmasa null). */
  limits: ModelLimits | null;
  requestsToday: number; tokensToday: number; requestsLastMinute: number; rateLimitedToday: number;
  status: "ok" | "idle" | "minute" | "day" | "unavailable";
  until: string | null; note: string;
};
/** Bitta kalitning bitta modeldagi bugungi holati. */
export type KeyModelRow = {
  model: string; display: string; requestsToday: number; tokensToday: number;
  /** Bitta kalit uchun kunlik limit (jadvalda bo'lmasa null) va qolgani. */
  rpd: number | null; left: number | null;
  status: "ok" | "idle" | "minute" | "day"; until: string | null;
};
/** Bitta kalit: bugungi sarf, qolgan so'rovlar (limiti ma'lum modellar bo'yicha) va holat. */
export type KeyLimitRow = {
  id: string; hint: string; requestsToday: number; tokensToday: number;
  /** Zanjirdagi, limiti ma'lum modellar bo'yicha: kuniga jami va bugun qolgani. */
  capacity: number; left: number;
  /** ok - ishlatilgan va ishlaydi; idle - bugun ishlatilmagan; exhausted - barcha modellarda limit tugagan; invalid - kalit yaroqsiz. */
  status: "ok" | "idle" | "exhausted" | "invalid";
  /** exhausted bo'lsa - eng yaqin tiklanish vaqti. */
  until: string | null; note: string; lastUsedUtc: string | null;
  models: KeyModelRow[];
};
export type GeminiUsageView = { day: string; keys: number; rows: ModelLimitRow[]; keyRows: KeyLimitRow[]; updatedAtUtc: string | null };

/**
 * Har kalit bo'yicha (saqlangan tartibda): worker va bot sarfi qo'shilgan, zanjirdagi har model uchun bepul tarif limiti va qolgani.
 * Google kalit uchun qolgan limitni bermaydi - sarf o'zimiz sanaymiz; 429 olingan model shu kalitda tiklanguncha 0 qoldi deb olinadi.
 */
export function buildKeyRows(docs: UsageDoc[], cfg: { models?: string[]; model?: string }, keys: { id: string; hint: string }[], now = Date.now()): KeyLimitRow[] {
  const chain = modelChain(cfg.models, cfg.model);
  const resetAt = new Date(nextPacificMidnight(now)).toISOString();
  return keys.map((key) => {
    const parts = docs.map((d) => d.perKey?.[key.id]).filter((k): k is KeyUsage => !!k);
    // model id (kichik harf) → shu kalitning barcha yozuvlardagi sarfi
    const byModel = new Map<string, KeyModelUsage[]>();
    for (const p of parts) for (const [m, u] of Object.entries(p.models ?? {})) byModel.set(m.toLowerCase(), [...(byModel.get(m.toLowerCase()) ?? []), u]);
    const used = new Set<string>();
    const find = (name: string) => {
      const n = name.trim().toLowerCase(), slug = n.replace(/\s+/g, "-");
      for (const [k, us] of byModel) {
        if (used.has(k)) continue;
        if (k === n || k === slug || us.some((u) => u.display?.trim().toLowerCase() === n) || k.startsWith(slug + "-preview") || k.startsWith(slug + "-0") || k.startsWith(slug + "-latest")) return [k, us] as const;
      }
      return null;
    };
    const modelRow = (name: string, id: string, us: KeyModelUsage[]): KeyModelRow => {
      const display = us.find((u) => u.display)?.display || name;
      const lim = limitsFor(id, display);
      const requests = us.reduce((a, u) => a + u.requests, 0);
      const limited = us.map((u) => ({ t: u.limitedUntil ? Date.parse(u.limitedUntil) : 0, day: !!u.perDay })).filter((x) => x.t > now).sort((a, b) => b.t - a.t)[0];
      const day = !!limited && (limited.day || limited.t - now > 10 * 60_000);
      const status: KeyModelRow["status"] = limited ? (day ? "day" : "minute") : requests > 0 ? "ok" : "idle";
      const rpd = lim?.rpd ?? null;
      return {
        model: id, display, requestsToday: requests, tokensToday: us.reduce((a, u) => a + u.tokens, 0), rpd,
        left: rpd === null ? null : status === "day" ? 0 : Math.max(0, rpd - requests),
        status, until: limited ? new Date(limited.t).toISOString() : null,
      };
    };
    const models = chain.map((name) => { const hit = find(name); if (hit) used.add(hit[0]); return modelRow(name, hit?.[0] ?? name, hit?.[1] ?? []); });
    for (const [k, us] of byModel) if (!used.has(k)) models.push(modelRow(us.find((u) => u.display)?.display || k, k, us));
    const known = models.filter((m) => m.rpd !== null);
    const capacity = known.reduce((a, m) => a + m.rpd!, 0), left = known.reduce((a, m) => a + m.left!, 0);
    const invalid = parts.map((p) => p.invalid).find((x) => x) ?? "";
    const requests = models.reduce((a, m) => a + m.requestsToday, 0);
    const blocked = models.filter((m) => m.status === "day" || m.status === "minute" || m.left === 0);
    const exhausted = models.length > 0 && blocked.length === models.length;
    const soonest = models.map((m) => (m.status === "minute" && m.until ? Date.parse(m.until) : 0)).filter(Boolean).sort((a, b) => a - b)[0];
    const lastUsed = parts.map((p) => p.lastUsedUtc ?? "").filter(Boolean).sort().at(-1) ?? null;
    return {
      id: key.id, hint: key.hint, requestsToday: requests, tokensToday: models.reduce((a, m) => a + m.tokensToday, 0), capacity, left,
      status: invalid ? "invalid" : exhausted ? "exhausted" : requests > 0 ? "ok" : "idle",
      until: !invalid && exhausted ? (soonest ? new Date(soonest).toISOString() : resetAt) : null,
      note: invalid, lastUsedUtc: lastUsed, models,
    };
  });
}

/**
 * Egasi uchun jadval: zanjir tartibida har model, worker va bot sarfi qo'shilgan, bepul tarif limiti bilan.
 * Zanjirdagi nom (AI Studio nomi) sarf yozuvidagi API id bilan nomi yoki id'si orqali bog'lanadi.
 */
export function buildUsageView(docs: UsageDoc[], cfg: { models?: string[]; model?: string }, keys: number, now = Date.now(), keyInfos: { id: string; hint: string }[] = []): GeminiUsageView {
  const chain = modelChain(cfg.models, cfg.model);
  const all = new Map<string, ModelUsage[]>();
  for (const d of docs) for (const u of Object.values(d.models)) {
    const k = u.model.toLowerCase();
    all.set(k, [...(all.get(k) ?? []), u]);
  }
  const used = new Set<string>();
  const findFor = (name: string) => {
    const n = name.trim().toLowerCase(), slug = n.replace(/\s+/g, "-");
    for (const [k, us] of all) {
      if (used.has(k)) continue;
      if (k === n || k === slug || us.some((u) => u.display?.trim().toLowerCase() === n) || k.startsWith(slug + "-preview") || k.startsWith(slug + "-0") || k.startsWith(slug + "-latest")) return [k, us] as const;
    }
    return null;
  };
  const row = (name: string, model: string, us: ModelUsage[], primary: boolean): ModelLimitRow => {
    const sum = (f: (u: ModelUsage) => number) => us.reduce((a, u) => a + f(u), 0);
    const display = us.find((u) => u.display)?.display || name;
    const latest = (f: (u: ModelUsage) => string | null | undefined) => us.map((u) => (f(u) ? Date.parse(f(u)!) : 0)).reduce((a, b) => Math.max(a, b), 0);
    const day = latest((u) => u.dayLimitedUntil), minute = latest((u) => u.minuteLimitedUntil);
    const unavailable = us.map((u) => u.unavailable).find((x) => x) ?? "";
    const requests = sum((u) => u.requests);
    const status: ModelLimitRow["status"] = day > now ? "day" : minute > now ? "minute" : unavailable ? "unavailable" : requests > 0 ? "ok" : "idle";
    return {
      model, display, primary, limits: limitsFor(model, display),
      requestsToday: requests, tokensToday: sum((u) => u.tokens),
      requestsLastMinute: sum((u) => (u.recent ?? []).filter((t) => t >= now / 1000 - 60).length),
      rateLimitedToday: sum((u) => u.rateLimited),
      status, until: status === "day" ? new Date(day).toISOString() : status === "minute" ? new Date(minute).toISOString() : null,
      note: status === "unavailable" ? unavailable : "",
    };
  };
  const rows: ModelLimitRow[] = chain.map((name, i) => {
    const hit = findFor(name);
    if (hit) used.add(hit[0]);
    return row(name, hit?.[0] ?? name, hit?.[1] ?? [], i === 0);
  });
  for (const [k, us] of all) if (!used.has(k)) rows.push(row(us[0].display || k, k, us, false));
  const updated = docs.map((d) => d.updatedAtUtc).filter(Boolean).sort().at(-1) ?? null;
  return { day: pacificDay(now), keys, rows, keyRows: buildKeyRows(docs, cfg, keyInfos, now), updatedAtUtc: updated };
}
