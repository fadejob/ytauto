"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Copy, ExternalLink, Heart, MessageCircle, Eye, Plus, RotateCcw, Sparkles, Users } from "lucide-react";
import { haptic, openExternal } from "@/lib/client";
import type { AudienceIdea, AudienceState, AudienceVideo } from "@/lib/types";
import { Alert, Btn, HookLine, HookSlab, Skel, Status } from "./ui";
import s from "./Channel.module.css";

const num = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const when = (iso: string) => new Date(iso).toLocaleString("uz-UZ", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * «Auditoriya tahlili»: faqat foydalanuvchi bosganda ishlaydi. Eng ko'p layk/izoh olgan videolar (mavzu, muqova dizayni, izohlar),
 * lo'nda xulosalar, auditoriya talablari, har taraflama dizayn prompti va 2 ta yangi mavzu. Tahlil vaqti ko'rsatiladi.
 */
export default function Audience({ a, starting, onRun, onUseIdea, toast }: {
  a: AudienceState; starting: boolean; onRun: () => void; onUseIdea: (i: AudienceIdea) => void; toast: (m: string, bad?: boolean) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [prompt, setPrompt] = useState(false);
  const x = a.insights;
  const running = a.status === "running";

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); haptic.ok(); toast("Nusxalandi."); }
    catch { toast("Nusxalab bo'lmadi — matnni qo'lda belgilang.", true); }
  };

  return (
    <section className="card" aria-busy={running}>
      <div className={s.analysis}>
        <div style={{ display: "grid", gap: 2 }}>
          <b style={{ fontSize: 17, display: "inline-flex", alignItems: "center", gap: 8 }}><Users size={18} />Auditoriya tahlili</b>
          {running ? <Status tone="accent">O&apos;rganilmoqda</Status>
            : x ? <span className="sub" style={{ fontSize: 13 }}>O&apos;rganilgan: {when(x.analyzedAt)} · {x.videosScanned} video</span>
              : <span className="sub" style={{ fontSize: 13 }}>Hali o&apos;rganilmagan</span>}
        </div>
        <Btn tone={x ? "secondary" : "primary"} size="sm" icon={RotateCcw} loading={starting || running} onClick={onRun}>
          {x ? "Qayta o'rganish" : "Auditoriyani o'rganish"}
        </Btn>
      </div>

      {a.error && !running ? <Alert><b>Oxirgi tahlil xatosi</b><br />{a.error}</Alert> : null}

      {running ? (
        <>
          <p className={s.runningText}>Eng ko&apos;p layk va izoh olgan videolar Gemini bilan ko&apos;rilmoqda: mavzu, muqova dizayni, izohlar. Odatda 2–4 daqiqa, sahifa o&apos;zi yangilanadi.</p>
          <Skel h={12} /><Skel h={12} w="80%" /><Skel h={12} w="60%" />
        </>
      ) : null}

      {!x && !running ? (
        <p className={s.runningText}>
          Bosilganda kanalning oxirgi 50 ta videosi statistikasidan auditoriyaga eng yoqqan (layk, izoh) videolar topiladi va o&apos;rganiladi:
          mavzusi, muqova dizayni, izohlarda nima deyilgani. Natijada lo&apos;nda xulosalar, dizayn prompti, 2 ta yangi mavzu va shu talablar
          asosida 5 ta g&apos;oya chiqadi. Avtomatik ishlamaydi · Gemini limitidan sarflanadi.
        </p>
      ) : null}

      {x && !running ? (
        <>
          {x.audience ? <p className={s.summaryText}>{x.audience}</p> : null}
          <List label="Xulosalar" items={x.conclusions} />
          <List label="Auditoriya talablari" items={x.wants} />
          <List label="Yoqmaydi" items={x.avoid} />

          {x.topVideos.length ? (
            <div style={{ display: "grid", gap: 8 }}>
              <span className="label">Eng ko&apos;p layk va izoh olgan videolar</span>
              {x.topVideos.map((v) => (
                <TopVideo key={v.videoId} v={v} open={open === v.videoId} toggle={() => { haptic.tap(); setOpen(open === v.videoId ? null : v.videoId); }} />
              ))}
            </div>
          ) : null}

          {x.designPrompt ? (
            <div className={s.snippet}>
              <span className="label">Dizayn</span>
              {x.designNotes.length ? <ul>{x.designNotes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Btn tone="ghost" size="sm" icon={prompt ? ChevronUp : ChevronDown} aria-expanded={prompt} onClick={() => setPrompt((p) => !p)}>
                  {prompt ? "Promptni yashirish" : "To'liq dizayn prompti"}
                </Btn>
                <Btn tone="ghost" size="sm" icon={Copy} onClick={() => void copy(x.designPrompt)}>Nusxalash</Btn>
              </div>
              {prompt ? <div className="pre">{x.designPrompt}</div> : null}
            </div>
          ) : null}

          {x.ideas.length ? (
            <div style={{ display: "grid", gap: 8 }}>
              <span className="label">Auditoriyaga mos 2 ta yangi mavzu</span>
              {x.ideas.map((i, k) => (
                <article key={k} className={cx("card", s.idea)} style={{ background: "var(--sunken)" }}>
                  {i.hook ? <HookSlab><div className="q">{i.hook}</div></HookSlab> : null}
                  <div className={s.about}>
                    <div className={cx(s.topic, s.topicLg)}>{i.title || i.topic}</div>
                    {i.title && i.topic && i.title !== i.topic ? <div className={s.notes}>{i.topic}</div> : null}
                    {i.notes ? <div className={s.notes}>{i.notes}</div> : null}
                    {i.reason ? <div className={s.reason}><Sparkles size={14} /><span>{i.reason}</span></div> : null}
                  </div>
                  <div className={s.actions}>
                    <Btn icon={Plus} onClick={() => { haptic.tap(); onUseIdea(i); }}>Qo&apos;shish</Btn>
                    {i.thumbnailPrompt ? <Btn tone="ghost" icon={Copy} onClick={() => void copy(i.thumbnailPrompt)}>Muqova prompti</Btn> : null}
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function List({ label, items }: { label: string; items: string[] }) {
  if (!items?.length) return null;
  return (
    <div className={s.snippet}>
      <span className="label">{label}</span>
      <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

function TopVideo({ v, open, toggle }: { v: AudienceVideo; open: boolean; toggle: () => void }) {
  const rows: [string, string][] = [
    ["Mavzu", v.topic],
    ["Nega yoqdi", v.whyItWorked],
    ["Sarlavha formulasi", v.titleFormula],
    ["Muqova dizayni", v.thumbnail],
    ["Vizual uslub", v.visualStyle],
  ];
  return (
    <div className={s.detail}>
      <button type="button" className={s.topRow} aria-expanded={open} onClick={toggle}>
        {/* eslint-disable-next-line @next/next/no-img-element -- YouTube muqovasi, optimizatsiya kerak emas */}
        <img className={s.topThumb} src={`https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`} alt="" loading="lazy" />
        <span style={{ display: "grid", gap: 4, minWidth: 0, textAlign: "left" }}>
          <b className={s.vtitle}>{v.title}</b>
          <span className={cx(s.stats, "tnum")}>
            <span><Eye size={13} />{num(v.views)}</span><span><Heart size={13} />{num(v.likes)}</span><span><MessageCircle size={13} />{num(v.comments)}</span>
            <span>{v.engagement}%</span>
          </span>
        </span>
        {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>
      {open ? (
        <>
          {v.hook ? <HookLine>{v.hook}</HookLine> : null}
          <dl>{rows.filter(([, val]) => !!val).map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
          {v.commentThemes.length ? (
            <div style={{ display: "grid", gap: 4 }}>
              <span className="label">Izohlarda</span>
              <ul style={{ margin: 0, paddingLeft: 18 }}>{v.commentThemes.map((c, i) => <li key={i}>{c}</li>)}</ul>
            </div>
          ) : null}
          <span className="sub" style={{ fontSize: 12 }}>{v.source === "video" ? "Video, muqova va izohlar ko'rib chiqildi" : "Video ochilmadi — muqova, sarlavha va izohlardan"}</span>
          <button type="button" className="linkbtn" onClick={() => openExternal(`https://youtu.be/${v.videoId}`)}><ExternalLink size={14} />YouTube&apos;da ochish</button>
        </>
      ) : null}
    </div>
  );
}
