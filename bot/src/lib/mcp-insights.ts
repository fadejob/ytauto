import "server-only";
import { sql } from "./db";
import { pricingInfo, priceVideo, type JobUsage, type VideoCost } from "./costs";
import { demoCosts, demoLogs, demoRuns, isDemo } from "./demo";
import { McpToolError } from "./demo-video";
import { getJobLogs } from "./history";
import { activeChannelId, findChannel } from "./youtube";
import { StatusText } from "./types";

/**
 * Claude Code (MCP) orqali kanal tahlili: har video xarajati (Claude, Gemini, server), kanal loglari (shu kanal videolarining
 * hodisalari va worker ishga tushishlari) va bitta videoning to'liq logi (bosqichlar + hodisalar). Hammasi faqat o'qiydi va
 * ulanish kanaliga cheklangan (kanal MCP'sida - o'sha kanal; kanalga hali bog'lanmagan vazifalar ham, list_topics kabi).
 */

type Json = Record<string, unknown>;
const fail = (m: string): never => { throw new McpToolError(m); };

const STAGES = ["", "script", "voice", "align", "edit", "render", "validate", "archive", "upload"];
const STAGE_STATES = ["pending", "running", "done", "failed", "skipped"];
const LEVELS: Record<string, string[]> = { all: ["DEBUG", "INFO", "WARN", "ERROR"], info: ["INFO", "WARN", "ERROR"], warn: ["WARN", "ERROR"], error: ["ERROR"] };

const int = (v: unknown, def: number, min: number, max: number) => {
  if (v === undefined || v === null || v === "") return def;
  const n = Number(v);
  if (!Number.isInteger(n)) fail(`Butun son kutilgan (berildi: ${String(v)}).`);
  return Math.min(max, Math.max(min, n));
};
const levels = (v: unknown) => {
  const k = String(v ?? "info").toLowerCase();
  return LEVELS[k] ?? fail(`level: all, info, warn yoki error (berildi: ${String(v)}).`);
};
const usd = (n: number) => Math.round(n * 10000) / 10000;

async function channelInfo() {
  const id = await activeChannelId();
  return id ? (await findChannel(id)) ?? { id, title: "" } : null;
}

/** Vazifa shu ulanish kanaliniki (yoki hali kanalga bog'lanmagan) - aks holda sababli xato. */
async function ensureOwn(id: number) {
  if (isDemo()) return;
  const [r] = await sql()`SELECT channel_id FROM ytauto.jobs WHERE id = ${id}`;
  if (!r) fail(`#${id} topilmadi.`);
  const own = r.channel_id as string;
  if (own !== "" && own !== (await activeChannelId())) fail(`#${id} boshqa YouTube kanalining videosi — o'sha kanalning ytauto MCP'si orqali so'rang.`);
}

function costView(v: VideoCost) {
  return {
    id: v.id, title: v.title, status: StatusText[v.status] ?? String(v.status),
    total_usd: usd(v.total),
    claude_usd: usd(v.claude.usd), gemini_usd: usd(v.gemini.usd), server_usd: usd(v.server.usd),
    started_at_utc: v.startedAt, finished_at_utc: v.finishedAt, work_minutes: Math.round(v.wallSec / 6) / 10, runs: v.runs,
    claude_models: v.claude.models.map((m) => ({ model: m.model, usd: usd(m.usd), input_tokens: m.input, output_tokens: m.output, cached_tokens: m.cached, calls: m.calls, priced_as: m.priced, price_guessed: m.guessed })),
    gemini_models: v.gemini.models.map((m) => ({ model: m.model, usd: usd(m.usd), input_tokens: m.input, output_tokens: m.output, cached_tokens: m.cached, calls: m.calls, priced_as: m.priced, price_guessed: m.guessed })),
    server: { cpu_seconds: Math.round(v.server.cpuSec), ram_gb_hours: Math.round(v.server.ramGbHours * 1000) / 1000, peak_ram_mb: Math.round(v.server.peakRamMb), machine: v.server.machine, measured: v.server.measured },
  };
}

/** get_video_costs: shu kanal videolari xarajati (yoki bittasi), jami va narx jadvali. */
export async function videoCosts(args: Json) {
  const limit = int(args.limit, 30, 1, 100);
  const jobId = args.job_id === undefined ? null : int(args.job_id, 0, 1, Number.MAX_SAFE_INTEGER);
  let videos: VideoCost[];
  if (isDemo()) videos = demoCosts().filter((v) => jobId === null || v.id === jobId).slice(0, limit);
  else {
    if (jobId !== null) await ensureOwn(jobId);
    const ch = await activeChannelId();
    const rows = jobId !== null
      ? await sql()`SELECT id::int AS id, COALESCE(NULLIF(title, ''), topic) AS title, status, cost_json FROM ytauto.jobs WHERE id = ${jobId}`
      : await sql()`SELECT id::int AS id, COALESCE(NULLIF(title, ''), topic) AS title, status, cost_json FROM ytauto.jobs
          WHERE channel_id IN (${ch}, '') AND cost_json IS NOT NULL ORDER BY id DESC LIMIT ${limit}`;
    videos = rows.flatMap((r) => {
      if (!r.cost_json) return [];
      try { return [priceVideo({ id: r.id as number, title: r.title as string, status: r.status as number }, JSON.parse(r.cost_json as string) as JobUsage)]; }
      catch { return []; }
    });
  }
  if (jobId !== null && videos.length === 0) fail(`#${jobId} uchun xarajat hali yozilmagan (video tayyorlanmagan yoki eski versiyada qilingan).`);
  const sum = (f: (v: VideoCost) => number) => usd(videos.reduce((a, v) => a + f(v), 0));
  const p = pricingInfo();
  return {
    channel: await channelInfo(),
    totals: {
      videos: videos.length, total_usd: sum((v) => v.total), claude_usd: sum((v) => v.claude.usd), gemini_usd: sum((v) => v.gemini.usd),
      server_usd: sum((v) => v.server.usd), average_usd: videos.length ? usd(videos.reduce((a, v) => a + v.total, 0) / videos.length) : 0,
    },
    videos: videos.map(costView),
    pricing: { prices_as_of: p.asOf, server: p.server, usd_per_vcpu_hour: p.cpuPerVcpuHour, usd_per_ram_gb_hour: p.ramPerGbHour },
    note: "Costs are estimates: Claude/Gemini tokens recorded by the PC times public API prices (prices_as_of); server = CPU and RAM time measured on the PC, priced as a cloud server share. price_guessed = model not in the price table, priced like the nearest one.",
  };
}

/** get_channel_logs: shu kanal videolarining oxirgi hodisalari (yangisi birinchi) va ularga tegishli worker ishga tushishlari. */
export async function channelLogs(args: Json) {
  const limit = int(args.limit, 150, 1, 500);
  const lv = levels(args.level);
  const runsLimit = int(args.runs, 15, 0, 50);
  if (isDemo()) {
    const ev = demoLogs(1)?.events ?? [];
    return { channel: await channelInfo(), events: ev.filter((e) => lv.includes(e.level)).slice(-limit).reverse(), worker_runs: demoRuns().slice(0, runsLimit) };
  }
  const ch = await activeChannelId();
  const [events, runs] = await Promise.all([
    sql()`
      SELECT e.id::int AS id, e.job_id::int AS job_id, j.topic, e.at_utc, e.level, e.stage, e.message
      FROM ytauto.job_events e JOIN ytauto.jobs j ON j.id = e.job_id
      WHERE j.channel_id IN (${ch}, '') AND e.level IN ${sql()(lv)}
      ORDER BY e.id DESC LIMIT ${limit}`,
    runsLimit === 0 ? Promise.resolve([]) : sql()`
      SELECT r.run_id, r.started_at_utc, r.finished_at_utc, r.outcome, r.job_id::int AS job_id, r.message, r.trigger, r.machine
      FROM ytauto.worker_runs r JOIN ytauto.jobs j ON j.id = r.job_id
      WHERE j.channel_id IN (${ch}, '') ORDER BY r.started_at_utc DESC LIMIT ${runsLimit}`,
  ]);
  return {
    channel: await channelInfo(),
    level: String(args.level ?? "info"),
    events: events.map((e) => ({
      at_utc: (e.at_utc as Date).toISOString(), level: e.level, job_id: e.job_id, topic: e.topic, stage: e.stage ?? undefined, message: e.message,
    })),
    worker_runs: runs.map((r) => ({
      run_id: r.run_id, job_id: r.job_id, started_at_utc: (r.started_at_utc as Date).toISOString(),
      finished_at_utc: r.finished_at_utc ? (r.finished_at_utc as Date).toISOString() : null,
      outcome: r.outcome ?? null, trigger: r.trigger ?? null, machine: r.machine ?? null, message: r.message ?? null,
    })),
    note: "events are newest first. Use get_video_logs for the full log of one video (all stages, oldest first).",
  };
}

/** get_video_logs: bitta videoning bosqichlari (holat, urinishlar, vaqt, xato) va hodisalari (eskisi birinchi), xohlasa xarajati bilan. */
export async function videoLogs(args: Json) {
  const id = int(args.job_id, 0, 1, Number.MAX_SAFE_INTEGER);
  if (!id) fail("job_id kerak (list_topics dagi id).");
  const limit = int(args.limit, 400, 1, 2000);
  const lv = levels(args.level);
  await ensureOwn(id);
  const logs = await getJobLogs(id, limit);
  if (!logs) fail(`#${id} topilmadi.`);
  const l = logs!;
  let cost: ReturnType<typeof costView> | null = null;
  if (args.include_cost !== false && !isDemo()) {
    const [r] = await sql()`SELECT COALESCE(NULLIF(title, ''), topic) AS title, status, cost_json FROM ytauto.jobs WHERE id = ${id}`;
    if (r?.cost_json) {
      try { cost = costView(priceVideo({ id, title: r.title as string, status: r.status as number }, JSON.parse(r.cost_json as string) as JobUsage)); } catch { cost = null; }
    }
  }
  return {
    channel: await channelInfo(),
    id: l.id, topic: l.topic, status: StatusText[l.status] ?? String(l.status),
    stages: l.stages.map((s) => ({
      stage: STAGES[s.stage] ?? String(s.stage), state: STAGE_STATES[s.state] ?? String(s.state), attempts: s.attempts,
      duration_sec: s.durationMs === null ? null : Math.round(s.durationMs / 100) / 10, error: s.error ?? undefined,
    })),
    events: l.events.filter((e) => lv.includes(e.level)).map((e) => ({ at_utc: e.at, level: e.level, stage: e.stage ?? undefined, message: e.message })),
    cost,
  };
}
