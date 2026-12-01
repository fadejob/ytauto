"use client";

import { useEffect } from "react";

/**
 * Landing harakatlari: sahifa server HTML bo'lib chiqadi va JS'siz to'liq ko'rinadi. Bu komponent faqat klass qo'shadi:
 * - ildizga data-motion (shundan keyingina CSS [data-reveal] elementlarni yashirib, ko'ringanda chiqaradi);
 * - ko'rinish maydoniga kirgan [data-reveal] ga data-in (bir marta) va [data-play] ga data-in (kirsa/chiqsa - pauza uchun).
 * prefers-reduced-motion bo'lsa hech narsa qilmaydi (hammasi statik ko'rinadi).
 */
export default function Motion({ rootId }: { rootId: string }) {
  useEffect(() => {
    const root = document.getElementById(rootId);
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    root.setAttribute("data-motion", "");

    const reveal = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) { e.target.setAttribute("data-in", ""); reveal.unobserve(e.target); }
      }
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.12 });
    root.querySelectorAll("[data-reveal]").forEach((el) => reveal.observe(el));

    // Doimiy (loop) animatsiyalar faqat ekranda bo'lganda ishlaydi.
    const play = new IntersectionObserver((entries) => {
      for (const e of entries) e.target.toggleAttribute("data-in", e.isIntersecting);
    }, { threshold: 0 });
    root.querySelectorAll("[data-play]").forEach((el) => play.observe(el));

    return () => { reveal.disconnect(); play.disconnect(); root.removeAttribute("data-motion"); };
  }, [rootId]);
  return null;
}
