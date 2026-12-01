import type { Metadata } from "next";
import AppGate from "@/components/AppGate";
import Landing from "@/components/legal/Landing";

export const metadata: Metadata = {
  title: "YtAuto — Type a topic. Get a published YouTube video.",
  description: "YtAuto writes, narrates, edits and publishes YouTube videos to your channel on schedule. You only choose the topic.",
};

/**
 * "/" ikki xil: Telegram ichida - ilova (hydration'dan keyin yuklanadi, AppGate), oddiy brauzerda (va Google OAuth tekshiruvi
 * robotida) - ochiq bosh sahifa: ilova nomi, maqsadi, Privacy/Terms havolalari, login'siz. Qaysi biri ko'rinishini birinchi
 * chizishdan oldin layout'dagi skript belgilaydi (html.in-app); CSS globals.css da. Lokal dev/demo rejimda brauzerda ham ilova.
 */
export default function Page() {
  const browserApp = process.env.ALLOW_BROWSER_DEV === "1" || process.env.DEMO_MODE === "1";
  return (
    <div className="root-switch" data-browser-app={browserApp ? "1" : undefined}>
      <div className="landing-root"><Landing /></div>
      <div className="app-root"><AppGate browserApp={browserApp} /></div>
    </div>
  );
}
