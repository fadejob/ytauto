import type { ReactNode } from "react";
import {
  Activity, BatteryFull, Check, ChevronLeft, ChevronsUpDown, CircleHelp, Clapperboard, Ellipsis, Layers, ListVideo, Mic, Plus, Signal,
  SlidersHorizontal, Sparkles, SquarePlay, Tv, X,
} from "lucide-react";
import m from "./mockups.module.css";

/**
 * Landingdagi telefon/noutbuk mockuplari - YtAuto Telegram ilovasining haqiqiy dizayn tilida (krem fon, oq kartalar, 5 bo'lakli
 * bosqich chizig'i, suzuvchi tab bar), lekin inglizcha namunaviy kontent bilan. Faqat bezak: aria-hidden.
 */

type Tab = "Videos" | "Channel" | "AI" | "Activity" | "Settings";
const TABS: { name: Tab; Icon: typeof Clapperboard }[] = [
  { name: "Videos", Icon: Clapperboard }, { name: "Channel", Icon: Tv }, { name: "AI", Icon: Sparkles },
  { name: "Activity", Icon: Activity }, { name: "Settings", Icon: SlidersHorizontal },
];

export function Phone({ children, tab, className = "", size = "md" }: { children: ReactNode; tab?: Tab; className?: string; size?: "md" | "lg" }) {
  return (
    <div className={`${m.phone} ${size === "lg" ? m.phoneLg : ""} ${className}`} aria-hidden>
      <div className={m.screen}>
        <div className={m.status}>
          <span className={m.time}>9:41</span>
          <span className={m.island} />
          <span className={m.sys}><Signal size={12} /><BatteryFull size={12} /></span>
        </div>
        <div className={m.body}>{children}</div>
        {tab ? (
          <div className={m.tabbar}>
            {TABS.map(({ name, Icon }) => <span key={name} className={name === tab ? m.tabOn : m.tab}><Icon size={17} /></span>)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const STAGES = ["Script", "Voice", "Edit", "Render", "YouTube"];
function StageBar({ done, tone }: { done: number; tone: "accent" | "muted" }) {
  return (
    <div className={m.stages}>
      <div className={m.segs}>{STAGES.map((st, i) => <span key={st} className={i < done ? m.segDone : i === done ? (tone === "accent" ? m.segNow : m.segIdle) : m.seg} />)}</div>
      <div className={m.segLabels}>{STAGES.map((st, i) => <span key={st} className={i === done ? (tone === "accent" ? m.lblNow : m.lblOn) : ""}>{st}</span>)}</div>
    </div>
  );
}

function ChannelPill({ small }: { small?: boolean }) {
  return (
    <div className={`${m.chPill} ${small ? m.chPillSm : ""}`}>
      <span className={m.chAv}>B</span><b>Behind the Billions</b>{small ? null : <ChevronsUpDown size={13} />}
    </div>
  );
}

/** Videos tab: navbat. */
export function ScreenVideos() {
  return (
    <>
      <ChannelPill />
      <p className={m.focal}>4 <span>videos queued</span></p>
      <p className={m.sub}>Next one today, 18:00 · in English</p>
      <div className={m.segTabs}><span className={m.segTabOn}>Queued 4</span><span>Making 1</span><span>Live 12</span></div>
      <div className={m.card}>
        <span className={`${m.chip} ${m.chipAccent} ${m.chipLive}`}>Making · 68%</span>
        <b className={m.title}>How Nvidia became a $3T company</b>
        <StageBar done={2} tone="accent" />
        <span className={m.meta}>16:9 · today 18:00 · male voice</span>
      </div>
      <div className={m.card}>
        <span className={m.chip}>Queued</span>
        <b className={m.title}>The rise and fall of Nokia</b>
        <StageBar done={0} tone="muted" />
        <span className={m.meta}>16:9 · Fri 18:00 · my voice</span>
      </div>
    </>
  );
}

/** Channel tab: bugungi g'oyalar. */
export function ScreenIdeas() {
  return (
    <>
      <ChannelPill small />
      <p className={m.focalSm}>5 <span>ideas today</span></p>
      <div className={m.idea}>
        <div className={m.hook}>
          <span className={m.hookLabel}><CircleHelp size={12} /> HOOK</span>
          <b>Why does a Rolex cost more every year?</b>
        </div>
        <div className={m.ideaBody}>
          <b>How Rolex controls its own prices</b>
          <span>Waitlists, scarcity and the grey market.</span>
          <span className={m.btnMini}><Plus size={13} /> Add to queue</span>
        </div>
      </div>
    </>
  );
}

function DetailBar({ title }: { title: string }) {
  return (
    <div className={m.detailBar}>
      <span className={m.backLbl}><ChevronLeft size={18} />{title}</span>
      <span className={m.roundBtn}><Ellipsis size={15} /></span>
    </div>
  );
}

/** Videos tab -> chiqqan video sahifasi. */
export function ScreenPublished({ img = "/landing/yacht.jpg" }: { img?: string }) {
  return (
    <>
      <DetailBar title="Live videos" />
      <div className={m.thumb} style={{ backgroundImage: `url(${img})` }}><span className={m.dur}>9:42</span></div>
      <span className={`${m.chip} ${m.chipOk}`}>Live on YouTube</span>
      <b className={m.titleLg}>How billionaires really spend their money</b>
      <div className={m.facts}>
        <div><span>Script</span><b>1,412 words · 6 sources</b></div>
        <div><span>Length</span><b>9:42 · 1080p</b></div>
        <div><span>Thumbnail</span><b>Made by YtAuto</b></div>
      </div>
      <span className={m.btnDark}><SquarePlay size={14} /> Open on YouTube</span>
    </>
  );
}

/** AI tab: suhbat va takliflar. */
export function ScreenAI() {
  const sug = [["Why Blockbuster said no to Netflix", "Mon 18:00 · male voice"], ["The rise and fall of Nokia", "Wed 18:00 · male voice"], ["How Kodak missed digital photos", "Fri 18:00 · male voice"]];
  return (
    <>
      <b className={m.screenTitle}>AI assistant</b>
      <div className={m.bubbleMe}>Add 3 videos about famous business failures for next week</div>
      <div className={m.bubbleAi}>Here are 3 topics with dates and voices. Approve them?</div>
      {sug.map(([t, d]) => (
        <div key={t} className={m.sug}><div><b>{t}</b><span>{d}</span></div><span className={m.okDot}><Check size={13} /></span></div>
      ))}
      <span className={m.btnAccent}>Approve all 3</span>
    </>
  );
}

/** "New video" - pastdan ochiladigan oyna (tab barsiz). */
export function ScreenNewVideo() {
  return (
    <>
      <span className={m.handle} />
      <div className={m.sheetHead}><b className={m.screenTitle}>New video</b><span className={m.roundBtn}><X size={15} /></span></div>
      <div className={m.field}><span>Topic</span><b>Inside Costco&apos;s $1.50 hot dog</b></div>
      <span className={m.label}>Template</span>
      <div className={m.tpls}>
        {["/landing/yacht.jpg", "/landing/server-room.jpg", "/landing/ch-life.jpg"].map((src, i) => (
          <span key={src} className={i === 0 ? m.tplOn : m.tpl} style={{ backgroundImage: `url(${src})` }} />
        ))}
      </div>
      <div className={m.facts}>
        <div><span>Voice</span><b>My cloned voice</b></div>
        <div><span>Publish</span><b>Sun, 18:00</b></div>
        <div><span>Format</span><b>16:9 · long</b></div>
      </div>
      <span className={m.btnAccent}>Add to queue</span>
    </>
  );
}

/** Channel tab: o'rganilgan uslub va g'oyalar. */
export function ScreenChannel() {
  return (
    <>
      <div className={m.banner} style={{ backgroundImage: "url(/landing/ch-billions.jpg)" }} />
      <div className={m.who}><span className={m.chAvLg}>B</span><div><b>Behind the Billions</b><span>Learned from your last 30 videos</span></div></div>
      <div className={m.facts}>
        <div><span>Tone</span><b>Curious, confident</b></div>
        <div><span>Pacing</span><b>Fast hook · 8–10 min</b></div>
        <div><span>Voice</span><b>Deep male narrator</b></div>
      </div>
      <p className={m.focalXs}>5 <span>ideas today</span></p>
      {["How Rolex controls its prices", "The $1 deal that made Microsoft"].map((t) => (
        <div key={t} className={m.ideaRow}><b>{t}</b><span className={m.plus}><Plus size={13} /></span></div>
      ))}
    </>
  );
}

/** Noutbuk: kompyuterdagi YtAuto worker - AI montaj. */
export function Laptop() {
  const nav: [typeof Clapperboard, string][] = [[Clapperboard, "Tonight"], [ListVideo, "Queue"], [Layers, "Templates"], [Mic, "Voices"], [SlidersHorizontal, "Settings"]];
  const tracks: [string, number[], string][] = [["Video", [1, 1, 1, 1, 1, 1, 1, 1], m.clipInk], ["Voice", [1, 1, 1, 1, 1, 1, 1, 0], m.clipAccent], ["Captions", [1, 0, 1, 1, 0, 1, 1, 1], m.clipSoft], ["Music", [1, 1, 1, 1, 1, 1, 1, 1], m.clipLine], ["SFX", [0, 1, 0, 0, 1, 0, 1, 0], m.clipSoft]];
  const words = "It all started in a Denny's booth in 1993".split(" ");
  return (
    <div className={m.laptop} aria-hidden data-play>
      <div className={m.lid}>
        <div className={m.lscreen}>
          <aside className={m.side}>
            <span className={m.sideBrand}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/landing/logo-64.png" alt="" width={18} height={18} />YTAUTO
            </span>
            {nav.map(([Icon, l], i) => <span key={l} className={i === 0 ? m.sideOn : m.sideItem}><Icon size={13} />{l}</span>)}
          </aside>
          <div className={m.editor}>
            <div className={m.edTop}><b>Editing <span>· scene 14 of 21</span></b><span className={`${m.chip} ${m.chipAccent}`}>68%</span></div>
            <div className={m.preview} style={{ backgroundImage: "url(/landing/server-room.jpg)" }}>
              <span className={m.caption}>{words.map((w, i) => <span key={i} className={i === 5 ? m.wordOn : ""}>{w} </span>)}</span>
            </div>
            <div className={m.timeline}>
              <span className={m.playLane}><i className={m.playhead} /></span>
              {tracks.map(([l, segs, cls]) => (
                <div key={l} className={m.track}><span>{l}</span><div>{segs.map((v, i) => <i key={i} className={v ? cls : ""} />)}</div></div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className={m.base} />
    </div>
  );
}
