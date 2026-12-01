"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Receipt, RotateCw } from "lucide-react";
import { api, haptic } from "@/lib/client";
import type { CostsResponse, ModelCost, VideoCost } from "@/lib/costs";
import { StatusText } from "@/lib/types";
import { Alert, Btn, Empty, Skel } from "./ui";
import s from "./VideoCosts.module.css";

const PAGE = 8;
const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const p2 = (n: number) => String(n).padStart(2, "0");
const num = (n: number, d = 0) => {
  const [i, f] = Math.abs(n).toFixed(d).split(".");
  return (n < 0 ? "-" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (f ? "," + f : "");
};
/** $1.24 · $0.042 · $0.0031 - kichik summalar ham ko'rinsin. */
const usd = (v: number) => (v === 0 ? "$0" : v >= 1 ? `$${v.toFixed(2)}` : v >= 0.01 ? `$${v.toFixed(3)}` : v >= 0.0001 ? `$${v.toFixed(4)}` : "<$0.0001");
const when = (iso: string | null) => { if (!iso) return null; const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const dur = (sec: number) => (sec < 60 ? `${Math.max(0, Math.round(sec))} s` : sec < 5400 ? `${num(sec / 60)} daq` : `${num(sec / 3600, 1)} soat`);
const tok = (n: number) => (n >= 1e6 ? `${num(n / 1e6, 2)}M` : n >= 1e3 ? `${num(n / 1e3, 1)}k` : num(n));
const short = (m: string) => m.replace(/^models\//, "").replace(/^claude-/, "");

const PARTS = [
  { key: "claude", name: "Claude", color: "var(--ink)" },
  { key: "gemini", name: "Gemini", color: "var(--accent)" },
  { key: "server", name: "Server", color: "var(--faint)" },
] as const;

function ModelLine({ m }: { m: ModelCost }) {
  return (
    <li>
      <span className={s.model} title={m.guessed ? `Narx jadvalida yo'q — ${m.priced} narxida hisoblandi` : m.model}>{short(m.model)}{m.guessed ? " *" : ""}</span>
      <span className="sub tnum">{tok(m.input)} kirish · {tok(m.output)} chiqish{m.cached ? ` · ${tok(m.cached)} kesh` : ""}</span>
      <b className="tnum">{usd(m.usd)}</b>
    </li>
  );
}

function Breakdown({ v }: { v: VideoCost }) {
  return (
    <div className={s.breakdown}>
      <div className={s.part}>
        <div className={s.partHead}><i style={{ background: PARTS[0].color }} /><b>Claude Code</b><span className="sub">montaj</span><strong className="tnum">{usd(v.claude.usd)}</strong></div>
        {v.claude.models.length ? <ul className={s.models}>{v.claude.models.map((m) => <ModelLine key={m.model} m={m} />)}</ul> : <span className="sub">Ishlatilmagan</span>}
      </div>
      <div className={s.part}>
        <div className={s.partHead}><i style={{ background: PARTS[1].color }} /><b>Gemini</b><span className="sub">ssenariy, rasm rejasi</span><strong className="tnum">{usd(v.gemini.usd)}</strong></div>
        {v.gemini.models.length ? <ul className={s.models}>{v.gemini.models.map((m) => <ModelLine key={m.model} m={m} />)}</ul> : <span className="sub">Ishlatilmagan</span>}
      </div>
      <div className={s.part}>
        <div className={s.partHead}><i style={{ background: PARTS[2].color }} /><b>Server resurslari</b><span className="sub">Contabo VPS</span><strong className="tnum">{usd(v.server.usd)}</strong></div>
        {v.server.measured ? (
          <span className="sub tnum">
            CPU {dur(v.server.cpuSec)} · RAM {num(v.server.ramGbHours, 2)} GB·soat · eng ko&apos;p {num(v.server.peakRamMb / 1024, 1)} GB{v.server.machine ? ` · ${v.server.machine}` : ""}
          </span>
        ) : <span className="sub">O&apos;lchanmagan</span>}
        <span className={s.free}>OpenFilm va VoiceStudio — bepul; render va ovoz sarfi shu qatorga kirgan</span>
      </div>
    </div>
  );
}

export default function VideoCosts({ toast }: { toast: (m: string, bad?: boolean) => void }) {
  const [data, setData] = useState<CostsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api<CostsResponse>("/api/costs")); setError(null); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setError(m); toast(m, true); }
    finally { setLoading(false); }
  }, [toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount'da bir marta yuklanadi
    void load();
  }, [load]);

  const videos = data?.videos ?? [];
  const total = videos.reduce((a, v) => a + v.total, 0);
  const sum = (k: "claude" | "gemini" | "server") => videos.reduce((a, v) => a + v[k].usd, 0);

  return (
    <section className="card" aria-labelledby="costs-title">
      <div className="card-head">
        <div className="t">
          <h2 className="h2" id="costs-title">Video xarajatlari</h2>
          <span className="sub">AI tokenlari va server resurslari, har video uchun</span>
        </div>
        {data ? <span className={`sub tnum ${s.count}`}>{videos.length} ta</span> : null}
      </div>

      {!data && error ? (
        <>
          <Alert>Xarajatlarni olib bo&apos;lmadi: {error}</Alert>
          <Btn tone="secondary" icon={RotateCw} loading={loading} onClick={() => void load()}>Qayta urinish</Btn>
        </>
      ) : !data ? (
        <div className={s.skel} aria-busy="true" aria-label="Yuklanmoqda"><Skel h={28} w="45%" /><Skel h={10} r={999} /><Skel h={14} /><Skel h={14} w="80%" /></div>
      ) : videos.length === 0 ? (
        <Empty icon={Receipt} title="Hali hisob yo'q">Xarajat har video tayyorlanganda yoziladi (YtAuto yangilangandan keyingi videolar).</Empty>
      ) : (
        <>
          <div className={s.total}>
            <b className="tnum">{usd(total)}</b>
            <span className="sub tnum">jami · o&apos;rtacha {usd(total / videos.length)} / video</span>
          </div>
          <div className={s.bar} role="img" aria-label={PARTS.map((p) => `${p.name}: ${usd(sum(p.key))}`).join(", ")}>
            {PARTS.map((p) => <i key={p.key} style={{ width: `${total ? (sum(p.key) / total) * 100 : 0}%`, background: p.color }} />)}
          </div>
          <ul className={s.legend}>
            {PARTS.map((p) => <li key={p.key}><i style={{ background: p.color }} />{p.name}<b className="tnum">{usd(sum(p.key))}</b></li>)}
          </ul>

          <ul className={s.list}>
            {videos.slice(0, shown).map((v) => {
              const isOpen = open === v.id;
              const at = when(v.finishedAt);
              return (
                <li key={v.id}>
                  <button type="button" className={s.row} aria-expanded={isOpen} onClick={() => { haptic.tap(); setOpen(isOpen ? null : v.id); }}>
                    <span className={s.rowText}>
                      <b>{v.title}</b>
                      <span className={s.meta}>
                        <span className="tnum">#{v.id}</span>
                        {at ? <span className="tnum">{at}</span> : null}
                        <span className={`${s.time} tnum`} title="Video ustida ishlangan vaqt">{dur(v.wallSec)}{v.runs > 1 ? ` · ${v.runs} urinish` : ""}</span>
                        <span>{StatusText[v.status] ?? ""}</span>
                      </span>
                    </span>
                    <strong className="tnum">{usd(v.total)}</strong>
                    <ChevronDown size={18} className={`${s.chev} ${isOpen ? s.chevOpen : ""}`} aria-hidden />
                  </button>
                  {isOpen ? <Breakdown v={v} /> : null}
                </li>
              );
            })}
          </ul>
          {videos.length > shown ? (
            <Btn tone="secondary" size="sm" block onClick={() => { haptic.tap(); setShown((n) => n + PAGE); }}>
              Yana {Math.min(PAGE, videos.length - shown)} ta ko&apos;rsatish
            </Btn>
          ) : null}
          <div className={s.note}>
            Hisob AI&apos;siz, tayyor narx jadvali bo&apos;yicha ({data.pricing.asOf}): Claude va Gemini — rasmiy API narxi (bepul kalitda haqiqatda
            to&apos;lanmaydi); server — kompyuter sarflagan CPU va RAM {data.pricing.server} narxiga solishtirilgan
            (1 vCPU·soat {usd(data.pricing.cpuPerVcpuHour)}, 1 GB·soat {usd(data.pricing.ramPerGbHour)}). Vaqt — video ustida ishlangan jami vaqt.
          </div>
        </>
      )}
    </section>
  );
}
