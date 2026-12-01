import Link from "next/link";
import { ArrowLeft, Menu, Send } from "lucide-react";
import { contactEmail, NAV, TELEGRAM_CONTACT, TELEGRAM_HANDLE, UPDATED } from "./site";
import s from "./landing.module.css";

/** Logo: ikonka + YTAUTO yozuvi. Mobilda yozuv yashiriladi (faqat ikonka). */
export function Brand({ href = "/about" }: { href?: string }) {
  return (
    <Link href={href} className={s.brand} aria-label="YtAuto home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/landing/logo-64.png" alt="" width={40} height={40} />
      <span className={s.wordmark}>YTAUTO</span>
    </Link>
  );
}

/** Yuqori menyu (qorong'i fon ustida). Mobilda havolalar <details> ichida - JS'siz ochiladi. */
export function SiteNav({ back }: { back?: boolean }) {
  // Huquqiy sahifalardan bo'lim havolalari bosh sahifaga olib boradi.
  const base = back ? "/about" : "";
  return (
    <header className={s.nav}>
      <div className={s.navInner}>
        <Brand />
        {back ? (
          <Link href="/about" className={s.back}><ArrowLeft size={16} /> Back to home</Link>
        ) : (
          <>
            <nav className={s.navLinks} aria-label="Main">
              {NAV.map((n) => <a key={n.href} href={base + n.href}>{n.label}</a>)}
            </nav>
            <div className={s.navActions}>
              <a href={TELEGRAM_CONTACT} className={s.signIn}>Sign in</a>
              <a href={TELEGRAM_CONTACT} className={`${s.btn} ${s.btnSm}`}>Get started</a>
            </div>
            <details className={s.mobileMenu}>
              <summary aria-label="Open menu"><Menu size={24} /></summary>
              <div className={s.mobilePanel}>
                {NAV.map((n) => <a key={n.href} href={base + n.href}>{n.label}</a>)}
                <a href={TELEGRAM_CONTACT} className={`${s.btn} ${s.btnBlock}`}>Get started</a>
              </div>
            </details>
          </>
        )}
      </div>
    </header>
  );
}

export function SiteFooter({ onLanding }: { onLanding?: boolean }) {
  const base = onLanding ? "" : "/about";
  const email = contactEmail();
  return (
    <footer className={s.footer}>
      <div className={s.container}>
        <div className={s.footerTop}>
          <div className={s.footerBrand}>
            <Brand />
            <p>Topic in, YouTube video out — on your schedule.</p>
          </div>
          <div className={s.footerCols}>
            <div>
              <h4>Product</h4>
              {NAV.slice(0, 4).map((n) => <a key={n.href} href={base + n.href}>{n.label}</a>)}
            </div>
            <div>
              <h4>Help</h4>
              <Link href={`${base}#faq`}>FAQ</Link>
              {email ? <a href={`mailto:${email}`}>Contact</a> : null}
              <a href={TELEGRAM_CONTACT}><Send size={14} /> {TELEGRAM_HANDLE}</a>
            </div>
            <div>
              <h4>Legal</h4>
              <Link href="/privacy">Privacy Policy</Link>
              <Link href="/terms">Terms of Service</Link>
            </div>
          </div>
        </div>
        <div className={s.footerBottom}>
          <span>© {UPDATED.slice(-4)} YtAuto</span>
          <span>
            YtAuto uses YouTube API Services. YouTube is a trademark of Google LLC; YtAuto is not affiliated with Google.
          </span>
        </div>
      </div>
    </footer>
  );
}
