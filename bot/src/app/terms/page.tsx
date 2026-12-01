import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalShell, type LegalSection } from "@/components/legal/Legal";

export const metadata: Metadata = { title: "Terms of Service — YtAuto", description: "The rules for using YtAuto, in plain English." };

const sections: LegalSection[] = [
  { id: "service", title: "What YtAuto does", body: (
    <p>
      YtAuto turns topics you choose into narrated, edited videos and publishes them to the YouTube channel you connect. Part of the work runs on your own
      Windows computer with the YtAuto desktop app. By using YtAuto you agree to these terms and to the <Link href="/privacy">Privacy Policy</Link>.
    </p>
  ) },
  { id: "youtube", title: "YouTube", body: (
    <p>
      YtAuto uses YouTube API Services. By connecting a channel you agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a> and
      acknowledge the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>. You must own the channel you connect or be allowed to manage it.
      You can remove YtAuto&apos;s access at any time in the app or at <a href="https://myaccount.google.com/permissions">Google Account → Third-party access</a>.
    </p>
  ) },
  { id: "account", title: "Your account", body: (
    <ul>
      <li>Keep your YtAuto token private. Anyone with it can use your account.</li>
      <li>You are responsible for what happens in your account, including actions taken by an AI assistant you connect to it.</li>
      <li>You must be at least 13 years old (or the minimum age in your country) to use YtAuto.</li>
    </ul>
  ) },
  { id: "content", title: "Your content", body: (
    <ul>
      <li>You keep all rights to your topics, scripts, files, voice and videos. You give YtAuto only the permission needed to store and process them to provide the service.</li>
      <li>You are responsible for what is published on your channel. It must not infringe other people&apos;s rights, mislead viewers or break YouTube&apos;s policies —
        including disclosing altered or synthetic content where YouTube requires it.</li>
      <li>AI-written scripts and AI voices can contain mistakes. Check important content before it goes public.</li>
      <li>Only upload a recording of your own voice, or one you have permission to use.</li>
    </ul>
  ) },
  { id: "acceptable-use", title: "What you may not do", body: (
    <ul>
      <li>Make spam, illegal, hateful or misleading videos, or videos that impersonate someone.</li>
      <li>Use channels or accounts you are not allowed to use.</li>
      <li>Try to break, overload or reverse-engineer the service.</li>
    </ul>
  ) },
  { id: "plans", title: "Plans and payments", body: (
    <>
      <p>
        Plans are billed monthly in USD and include a number of videos each month. A video is one finished video up to 10 minutes long. When you use them all,
        extra videos are billed at your plan&apos;s per-video price at the end of the month. Unused videos do not roll over.
      </p>
      <p>You can cancel anytime; your plan stays active until the end of the month you paid for.</p>
    </>
  ) },
  { id: "trial", title: "Free trial", body: <p>We may offer a free Pro trial on request. When it ends, you choose a plan or stop using YtAuto.</p> },
  { id: "third-party", title: "Services we depend on", body: (
    <p>YtAuto depends on Google (YouTube, Gemini), Anthropic (Claude), Telegram, Supabase and Vercel. Their availability, limits — for example the YouTube API daily quota — and terms are outside our control.</p>
  ) },
  { id: "liability", title: "No guarantees", body: (
    <p>
      YtAuto is provided &quot;as is&quot;. We work hard to keep it reliable, but we cannot promise that every video will be perfect or that your channel will grow or
      earn money. To the maximum extent the law allows, we are not liable for lost data, lost revenue, channel strikes or other indirect damages.
    </p>
  ) },
  { id: "ending", title: "Ending the service", body: <p>You can stop using YtAuto and ask us to delete your account at any time. We may suspend accounts that break these terms.</p> },
  { id: "changes", title: "Changes to these terms", body: <p>We may update these terms; the date above shows the latest version. If you keep using YtAuto after a change, you accept the new terms.</p> },
  { id: "contact", title: "Contact", body: <p>Questions about these terms: <Contact />.</p> },
];

export default function Terms() {
  return (
    <LegalShell
      title="Terms of Service"
      intro="These are the rules for using YtAuto. We kept them short and simple. By creating an account, you agree to them."
      sections={sections}
    />
  );
}
