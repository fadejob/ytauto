import type { ReactNode } from "react";
import { SiteFooter, SiteNav } from "@/components/landing/Chrome";
import { contactEmail, TELEGRAM_CONTACT, TELEGRAM_HANDLE, UPDATED } from "@/components/landing/site";
import s from "@/components/landing/landing.module.css";

/**
 * Ochiq huquqiy sahifalar (/privacy, /terms) - Google OAuth Branding talab qiladi: Telegram'siz, auth'siz ochiladi.
 * Landing bilan bir xil nav/footer; chapda mundarija, o'ngda bo'limlar.
 */

export { UPDATED };

/** Aloqa: Telegram (asosiy) va CONTACT_EMAIL (server env, bo'lsa). */
export function Contact() {
  const email = contactEmail();
  return <><a href={TELEGRAM_CONTACT}>Telegram {TELEGRAM_HANDLE}</a>{email ? <> or <a href={`mailto:${email}`}>{email}</a></> : null}</>;
}

export type LegalSection = { id: string; title: string; body: ReactNode };

export function LegalShell({ title, intro, sections }: { title: string; intro: ReactNode; sections: LegalSection[] }) {
  return (
    <div className={s.legal}>
      <div className={s.legalHero}><SiteNav back /></div>
      <header className={s.legalHeader}>
        <div className={s.container}>
          <p className={s.eyebrow}>LEGAL</p>
          <h1 className={s.legalTitle}>{title}</h1>
          <p className={s.updated}>Last updated: {UPDATED}</p>
          <p className={s.intro}>{intro}</p>
        </div>
      </header>
      <div className={`${s.container} ${s.legalBody}`}>
        <nav className={s.toc} aria-label="On this page">
          <p>On this page</p>
          {sections.map((x, i) => <a key={x.id} href={`#${x.id}`}>{i + 1}. {x.title}</a>)}
        </nav>
        <div className={s.sections}>
          {sections.map((x, i) => (
            <section key={x.id} id={x.id}>
              <h2>{i + 1}. {x.title}</h2>
              {x.body}
            </section>
          ))}
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}
