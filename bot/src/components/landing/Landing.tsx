import Link from "next/link";
import { ArrowRight, ArrowUpRight, AudioLines, Check, CircleCheck, CirclePlay, FileText, Gift, Lightbulb, MessageCircle, Minus, Send } from "lucide-react";
import { SiteFooter, SiteNav } from "./Chrome";
import Motion from "./Motion";
import { Laptop, Phone, ScreenAI, ScreenChannel, ScreenIdeas, ScreenNewVideo, ScreenPublished, ScreenVideos } from "./Mockups";
import { CHANNELS, contactEmail, TELEGRAM_CONTACT, TELEGRAM_HANDLE } from "./site";
import s from "./landing.module.css";

/**
 * Ochiq bosh sahifa ("/" brauzerda va "/about"). Server tomonda to'liq HTML (JS'siz ham ishlaydi): mobil menyu va FAQ - <details>.
 * Google OAuth tekshiruvi uchun: ilova maqsadi, Google ma'lumotlaridan foydalanish va Privacy/Terms havolalari shu sahifada ko'rinadi.
 */

const STEPS = [
  ["Script", "Gemini researches the topic with Google Search and writes a hook-first script, title, description and tags."],
  ["Voice", "Your cloned voice or a studio narrator reads it. Every word is timed for subtitles."],
  ["Edit", "Claude directs each scene: footage, motion, captions, music and sound effects."],
  ["Render", "1080p render on your PC, then an automatic check for sound level, gaps and broken frames."],
  ["YouTube", "Uploaded with a thumbnail and goes public at the hour you chose."],
] as const;

const PLANS = [
  { name: "Starter", price: 4, who: "For trying an automated channel.", videos: 6, extra: "1.50",
    feats: ["1 YouTube channel", "Full AI pipeline: script to upload", "Telegram control app", "2 studio narrator voices", "Subtitles and thumbnails"] },
  { name: "Creator", price: 12, who: "For channels that post every few days.", videos: 20, extra: "1.25", popular: true,
    feats: ["Up to 3 YouTube channels", "Everything in Starter", "Your own cloned voice", "Daily topic ideas for your channel", "Music and sound effects", "Publish now"] },
  { name: "Pro", price: 20, who: "For multi-channel creators and agencies.", videos: 35, extra: "0.99",
    feats: ["Up to 10 YouTube channels", "Everything in Creator", "Team access with separate data", "Product demos from Claude Code", "Shorts and long-form", "Priority support"] },
];

const FAQ: [string, [string, string][]][] = [
  ["Getting started", [
    ["Do I need video editing skills?", "No. You choose a topic in Telegram. YtAuto writes the script, records the voice-over, edits, adds subtitles and a thumbnail, and uploads the video."],
    ["What do I need to run it?", "A Windows 10 or 11 computer with at least 8 GB of RAM and about 20 GB of free disk space, an internet connection and Telegram. One setup button installs everything else."],
    ["Does my computer have to stay on?", "Only during the work window you choose, for example 01:00–07:00. If it is off, videos wait in the queue and continue from the last finished step next time."],
    ["Which languages are supported?", "Videos, subtitles and YouTube titles are made in English. You can write your topics in any language — YtAuto translates them."],
  ]],
  ["Publishing & plans", [
    ["How does it publish to my channel?", "Connect YouTube with your Google account in one tap. Each video is uploaded as private and becomes public at the time you set, so you can check it first. “Publish now” makes it live within about two minutes."],
    ["Can I use my own voice?", "Yes, on Creator and Pro. Record a short sample in the app once. Every voice-over is then generated on your computer in that voice."],
    ["What counts as a video?", "One finished video up to 10 minutes long that YtAuto publishes for you. If you use all the videos in your plan, YtAuto keeps publishing and each extra video is billed at your plan's price at the end of the month."],
    ["How do I get the free Pro trial?", "Message us on Telegram and we will turn on a free Pro trial for your channel. No card needed."],
  ]],
];

const WAVE = [14, 26, 40, 22, 52, 70, 36, 58, 80, 48, 28, 64, 44, 20, 56, 74, 38, 24, 46, 32, 18, 36, 54, 28, 16, 30, 48, 62, 40, 22];

function Eyebrow({ children, dark }: { children: string; dark?: boolean }) {
  return <p className={dark ? s.eyebrowDark : s.eyebrow}>{children}</p>;
}

function Check2({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <li className={s.checkItem}><span className={dark ? s.checkDotDark : s.checkDot}><Check size={13} /></span>{children}</li>;
}

export default function Landing() {
  const email = contactEmail();
  return (
    <div className={s.site} id="ytauto-site" data-landing>
      <Motion rootId="ytauto-site" />
      {/* ------------------------------------------------------------------ hero */}
      <section className={s.hero}>
        <SiteNav />
        <div className={s.heroCopy}>
          <p className={s.pill}><span className={s.pillLive}>LIVE</span>3 YouTube channels already run on YtAuto</p>
          <h1 className={s.h1}>Type a topic.<br />Get a <em>published</em> YouTube video.</h1>
          <p className={s.heroLead}>
            YtAuto writes the script, records the voice-over, edits, adds subtitles and a thumbnail, then publishes to your channel on
            schedule. You only choose the topic.
          </p>
          <div className={s.ctas}>
            <a href={TELEGRAM_CONTACT} className={`${s.btn} ${s.btnLg}`}>Start for $4 / month <ArrowRight size={18} /></a>
            <a href="#how-it-works" className={`${s.btnGhostDark} ${s.btnLg}`}><CirclePlay size={18} /> See how it works</a>
          </div>
        </div>
        <div className={s.stage}>
          <div className={s.glow} />
          <div className={s.horizon} />
          <div className={`${s.ph} ${s.phLeft}`}><div className={`${s.rise} ${s.riseL}`}><div className={s.bob}><Phone tab="Channel"><ScreenIdeas /></Phone></div></div></div>
          <div className={`${s.ph} ${s.phRight}`}><div className={`${s.rise} ${s.riseR}`}><div className={`${s.bob} ${s.bobLate}`}><Phone tab="Videos"><ScreenPublished /></Phone></div></div></div>
          <div className={`${s.ph} ${s.phCenter}`}><div className={s.rise}><div className={`${s.bob} ${s.bobSlow}`}><Phone tab="Videos" size="lg"><ScreenVideos /></Phone></div></div></div>
          <div className={`${s.float} ${s.f1}`} aria-hidden><span className={s.floatIcon}><FileText size={16} /></span><div><b>Script ready</b><span>1,412 words · 6 sources</span></div></div>
          <div className={`${s.float} ${s.f2}`} aria-hidden><span className={s.floatIcon}><AudioLines size={16} /></span><div><b>Voice-over done</b><span>My cloned voice · 9:42</span></div></div>
          <div className={`${s.float} ${s.f3}`} aria-hidden><span className={s.floatIconOk}><CircleCheck size={16} /></span><div><b>Live on YouTube</b><span>Today 18:00</span></div></div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ proof */}
      <section className={s.proof}>
        <div className={`${s.container} ${s.proofInner}`}>
          <p>Already publishing every week with YtAuto</p>
          <ul>
            {CHANNELS.map((c) => (
              <li key={c.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.img} alt="" width={40} height={40} />
                <a href={c.url} target="_blank" rel="noopener">{c.name}</a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------------------------ how it works */}
      <section id="how-it-works" className={s.section}>
        <div className={s.container}>
          <div className={s.headSplit} data-reveal>
            <div><Eyebrow>HOW IT WORKS</Eyebrow><h2 className={s.h2}>You add a topic. Five steps later, it&apos;s on YouTube.</h2></div>
            <p className={s.lead}>The same five steps you see in the app. They run overnight on your computer, and if something fails YtAuto continues from the last finished step.</p>
          </div>
          <div className={s.flow} data-reveal style={{ "--i": 1 } as React.CSSProperties}>
            <div className={s.flowEnds}>
              <div className={s.endIn}><span className={s.endIcon}><Lightbulb size={17} /></span><div><span>Your topic</span><b>Why Lego almost went bankrupt</b></div></div>
              <ArrowRight className={s.flowArrow} size={22} />
              <div className={s.endOut}><span className={s.endIconOk}><CircleCheck size={17} /></span><div><span>Result</span><b>Live on YouTube · Tue 18:00</b></div></div>
            </div>
            <div className={s.flowBar} data-play>{STEPS.map(([t], i) => <span key={t} className={i < 3 ? s.barDone : i === 3 ? s.barNow : s.barTodo} />)}</div>
            <ol className={s.steps}>
              {STEPS.map(([t, d], i) => (
                <li key={t}><span className={i === 3 ? s.stepNumNow : s.stepNum}>0{i + 1}</span><b>{t}</b><p>{d}</p></li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ features */}
      <section id="features" className={`${s.section} ${s.tint}`}>
        <div className={s.container}>
          <div className={s.headLeft} data-reveal><Eyebrow>WHAT YOU GET</Eyebrow><h2 className={s.h2}>A video team that works while you sleep.</h2></div>
          <div className={s.bento}>
            <article data-reveal style={{ "--i": 1 } as React.CSSProperties} className={`${s.tile} ${s.tileWide}`}>
              <h3>Your own voice</h3>
              <p>Record a short sample once. Every video is narrated in a voice that sounds like you — or pick a studio narrator.</p>
              <div className={s.wave} aria-hidden data-play>{WAVE.map((h, i) => <i key={i} style={{ height: h }} className={i < 19 ? s.waveOn : ""} />)}</div>
              <div className={s.tileMeta}><span>my-voice.wav · 0:32</span><b>Voice model ready</b></div>
            </article>
            <article data-reveal style={{ "--i": 2 } as React.CSSProperties} className={s.tile}>
              <h3>Learns your channel</h3>
              <p>Reads your channel and latest videos, then matches the tone, pacing and topics your audience likes.</p>
              <dl className={s.styleList}>
                <div><dt>Tone</dt><dd>Curious, confident</dd></div>
                <div><dt>Pacing</dt><dd>Fast hook · 8–10 min</dd></div>
                <div><dt>Best topics</dt><dd>Brands &amp; money</dd></div>
              </dl>
            </article>
            <article data-reveal style={{ "--i": 0 } as React.CSSProperties} className={s.tile}>
              <div className={s.hookCard}><span>TODAY&apos;S IDEA</span><b>Why does a Rolex cost more every year?</b></div>
              <h3>Five ideas every morning</h3>
              <p>Picked for your channel. One tap adds an idea to the queue.</p>
            </article>
            <article data-reveal style={{ "--i": 1 } as React.CSSProperties} className={s.tile}>
              <ul className={s.switcher} aria-hidden>
                {CHANNELS.map((c, i) => (
                  <li key={c.name} className={i === 0 ? s.switchOn : ""}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.img} alt="" width={30} height={30} />{c.name}<span>{[4, 2, 3][i]} queued</span>
                  </li>
                ))}
              </ul>
              <h3>Many channels, one account</h3>
              <p>Each channel keeps its own voice, style and schedule.</p>
            </article>
            <article data-reveal style={{ "--i": 2 } as React.CSSProperties} className={s.tile}>
              <ul className={s.checks}>
                {["Sound level −14 LUFS", "No silent gaps", "No black frames", "Subtitles match the voice"].map((t) => <Check2 key={t}>{t}</Check2>)}
              </ul>
              <h3>Checked before upload</h3>
              <p>Nothing goes to YouTube until it passes the quality check.</p>
            </article>
          </div>
          <p className={s.also}>Also included: subtitles · thumbnails · music &amp; sound effects · scheduled publishing · Shorts and long videos · product demos from Claude Code</p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ inside */}
      <section className={s.section}>
        <div className={s.container}>
          <div className={s.headCenter} data-reveal>
            <Eyebrow>INSIDE YTAUTO</Eyebrow>
            <h2 className={s.h2}>Plan on your phone. Produced on your computer.</h2>
            <p className={s.lead}>The Telegram app is your remote control. The YtAuto worker runs on your Windows PC overnight — no cloud render fees and no upload limits.</p>
          </div>
          <div className={s.row} data-reveal>
            <div className={s.rowCopy}>
              <p className={s.step}>01 · PLAN</p>
              <h3 className={s.h3}>Tell it what you want. It plans the videos.</h3>
              <p className={s.lead}>Ask the AI assistant in plain words, or add a topic yourself. It suggests titles, dates and voices — you approve with one tap.</p>
              <ul className={s.checks}><Check2>Add up to 40 topics in one message</Check2><Check2>Pick template, voice and publish time</Check2><Check2>Works inside Telegram, nothing to install</Check2></ul>
            </div>
            <div className={s.pair}>
              <Phone tab="AI" className={s.pairBack}><ScreenAI /></Phone>
              <Phone className={s.pairFront}><ScreenNewVideo /></Phone>
            </div>
          </div>
          <div className={`${s.row} ${s.rowReverse}`} data-reveal>
            <div className={s.rowCopy}>
              <p className={s.step}>02 · PRODUCE</p>
              <h3 className={s.h3}>Made overnight on your computer.</h3>
              <p className={s.lead}>The worker writes, records, times every subtitle word and lets Claude direct the edit — scene by scene, with music and sound effects.</p>
              <ul className={s.checks}><Check2>Real footage and motion, not slideshows</Check2><Check2>Subtitles timed to each spoken word</Check2><Check2>Quality check before upload</Check2></ul>
            </div>
            <div className={s.laptopWrap}><Laptop /></div>
          </div>
          <div className={s.row} data-reveal>
            <div className={s.rowCopy}>
              <p className={s.step}>03 · PUBLISH &amp; LEARN</p>
              <h3 className={s.h3}>It publishes on time and learns what works.</h3>
              <p className={s.lead}>Videos go live with a title, description, tags and thumbnail. YtAuto studies your channel and suggests new topics every morning.</p>
              <ul className={s.checks}><Check2>Public at the hour you choose</Check2><Check2>Learns tone and pacing from your videos</Check2><Check2>One tap turns an idea into tomorrow&apos;s video</Check2></ul>
            </div>
            <div className={s.pair}>
              <Phone tab="Channel" className={s.pairBack}><ScreenChannel /></Phone>
              <Phone tab="Videos" className={s.pairFront}><ScreenPublished /></Phone>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ channels */}
      <section id="channels" className={`${s.section} ${s.tint}`}>
        <div className={s.container}>
          <div className={s.headSplit} data-reveal>
            <div><Eyebrow>REAL CHANNELS</Eyebrow><h2 className={s.h2}>Three channels already run on YtAuto.</h2></div>
            <p className={s.lead}>Every video on these channels — script, voice, edit and upload — was made by the same pipeline you get.</p>
          </div>
          <div className={s.channels}>
            {CHANNELS.map((c, ci) => (
              <a key={c.name} href={c.url} target="_blank" rel="noopener" className={s.channel} data-reveal style={{ "--i": ci } as React.CSSProperties}>
                <span className={s.channelBanner} style={{ backgroundImage: `url(${c.img})` }} />
                <span className={s.channelBody}>
                  <span className={s.channelTop}>
                    <span className={s.channelAv} style={{ background: c.color }}>{c.initials}</span>
                    <span className={s.liveChip}>Live on YouTube</span>
                  </span>
                  <b>{c.name}</b>
                  <span className={s.handle}>{c.handle}</span>
                  <span className={s.channelDesc}>{c.desc}</span>
                  <span className={s.channelFoot}><span>{c.niche}</span><span className={s.visit}>Visit channel <ArrowUpRight size={16} /></span></span>
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ pricing */}
      <section id="pricing" className={s.section}>
        <div className={s.container}>
          <div className={s.headCenter} data-reveal>
            <Eyebrow>PRICING</Eyebrow>
            <h2 className={s.h2}>Simple plans. Pay for the videos you publish.</h2>
            <p className={s.lead}>Every plan includes the full pipeline and a monthly number of videos. Need more? Keep publishing — each extra video is billed at the end of the month.</p>
          </div>
          <div className={s.plans}>
            {PLANS.map((p, pi) => (
              <article key={p.name} className={p.popular ? s.planPop : s.plan} data-reveal style={{ "--i": pi } as React.CSSProperties}>
                <div className={s.planTop}><h3>{p.name}</h3>{p.popular ? <span className={s.badge}>Most popular</span> : null}</div>
                <p className={s.planWho}>{p.who}</p>
                <p className={s.price}><b>${p.price}</b><span>/ month</span></p>
                <a href={TELEGRAM_CONTACT} className={p.popular ? `${s.btn} ${s.btnBlock}` : `${s.btnSoft} ${s.btnBlock}`}>Get started</a>
                <ul className={s.planFeats}>
                  <li className={s.featStrong}><Check size={16} />{p.videos} videos per month</li>
                  <li><Check size={16} />Extra videos ${p.extra} each</li>
                  {p.feats.map((f) => <li key={f}><Check size={16} />{f}</li>)}
                </ul>
              </article>
            ))}
          </div>
          <div className={s.trial} data-reveal>
            <div className={s.trialLeft}>
              <span className={s.trialIcon}><Gift size={22} /></span>
              <div><b>Try Pro for free</b><p>Message us on Telegram to get a free Pro trial for one channel. No card needed.</p></div>
            </div>
            <a href={TELEGRAM_CONTACT} className={s.btnDark}><Send size={16} /> Contact us on Telegram</a>
          </div>
          <p className={s.fine}>Prices in USD. A video is one finished, published video up to 10 minutes long. Unused videos don&apos;t roll over.</p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ faq */}
      <section id="faq" className={`${s.section} ${s.tint}`}>
        <div className={`${s.container} ${s.faq}`}>
          <div className={s.faqHead} data-reveal>
            <Eyebrow>FAQ</Eyebrow>
            <h2 className={s.h2}>Questions, answered.</h2>
            <p className={s.lead}>Straight answers about setup, publishing and pricing.</p>
            <div className={s.ask}>
              <div className={s.askHead}><span className={s.askIcon}><MessageCircle size={17} /></span><b>Still have a question?</b></div>
              <p>Write to {TELEGRAM_HANDLE} on Telegram — we usually reply within a few hours.</p>
              <a href={TELEGRAM_CONTACT} className={`${s.btnDark} ${s.btnBlock}`}><Send size={15} /> Message us on Telegram</a>
            </div>
          </div>
          <div className={s.faqGroups}>
            {FAQ.map(([g, items], gi) => (
              <div key={g} className={s.faqGroup} data-reveal style={{ "--i": gi } as React.CSSProperties}>
                <p className={s.eyebrow}>{g.toUpperCase()}</p>
                {items.map(([q, a], i) => (
                  <details key={q} className={s.qa} open={gi === 0 && i === 0}>
                    <summary>{q}<span className={s.toggle}><Minus size={14} className={s.iconMinus} /><span className={s.iconPlus} /></span></summary>
                    <p>{a}</p>
                  </details>
                ))}
              </div>
            ))}
            <div className={s.google} data-reveal>
              <h3>How YtAuto uses your Google account</h3>
              <p>
                When you choose <b>Connect YouTube</b>, Google asks you to allow YtAuto to upload videos, view your channel and manage your
                videos. YtAuto uses this access only to publish the videos you queued, show your channel and videos in the app, learn your
                channel&apos;s style for new scripts, and edit or delete a video when you ask. Your data is kept separate from other users and is
                never sold or used for advertising. Read the <Link href="/privacy">Privacy Policy</Link> and <Link href="/terms">Terms of Service</Link>.
                You can disconnect any time in the app or at <a href="https://myaccount.google.com/permissions">Google Account → Third-party access</a>.
                {email ? <> Contact: <a href={`mailto:${email}`}>{email}</a>.</> : null}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ cta */}
      <section className={s.cta} data-play>
        <div className={s.ctaGlow} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/landing/logo-256.png" alt="" width={72} height={72} />
        <h2 className={s.ctaTitle}>Your first video can be <em>scheduled tonight.</em></h2>
        <p className={s.ctaLead}>Connect your channel, add a topic, and wake up to a video waiting for its publish time.</p>
        <div className={s.ctas}>
          <a href={TELEGRAM_CONTACT} className={`${s.btn} ${s.btnLg}`}>Start for $4 / month <ArrowRight size={18} /></a>
          <a href={TELEGRAM_CONTACT} className={`${s.btnGhostDark} ${s.btnLg}`}><Send size={18} /> Ask for a free Pro trial</a>
        </div>
      </section>

      <SiteFooter onLanding />
    </div>
  );
}
