import type { Metadata } from "next";
import { Contact, LegalShell, type LegalSection } from "@/components/legal/Legal";

export const metadata: Metadata = { title: "Privacy Policy — YtAuto", description: "What data YtAuto collects, how it is used, stored and deleted, and your choices." };

const sections: LegalSection[] = [
  { id: "at-a-glance", title: "Google user data at a glance", body: (
    <>
      <p>This section summarizes how YtAuto handles data it receives from Google APIs (&quot;Google user data&quot;). The sections below give the details.</p>
      <ul>
        <li><b>Data accessed:</b> with your permission, your YouTube channel information (ID, title, description, logo, banner, statistics), your uploaded
          videos&apos; metadata (ID, title, description, tags, category, privacy status, schedule, statistics, thumbnail) and an OAuth token for your channel.
          YtAuto does not access your Gmail, contacts, Drive or any other Google service.</li>
        <li><b>Data usage:</b> only to provide the features you use — uploading the videos you queued, showing your channel and videos in YtAuto, tailoring
          new scripts to your channel&apos;s style, and editing or deleting a video when you ask. Never for advertising, never sold, and never used to train
          general AI models.</li>
        <li><b>Data sharing:</b> not shared with other users or third parties, except the service providers that run YtAuto for you (Google, Supabase, Vercel)
          and when required by law.</li>
        <li><b>Storage &amp; protection:</b> stored in your account only, isolated from other accounts with row-level security, sent only over HTTPS. OAuth
          tokens stay on our server; your computers receive only short-lived access tokens.</li>
        <li><b>Retention &amp; deletion:</b> kept while your channel is connected. Disconnecting a channel deletes its token immediately. Ask us to delete your
          account and all its data at any time — we do it within 30 days.</li>
      </ul>
      <p>
        YtAuto uses <b>YouTube API Services</b>. By connecting a channel you also agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>;
        Google&apos;s handling of your data is described in the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.
      </p>
    </>
  ) },
  { id: "collect", title: "What we collect", body: (
    <>
      <h3>Account data</h3>
      <ul>
        <li>Your Telegram user ID (to link Telegram to your YtAuto account) and display name (shown in the app only while you use it).</li>
        <li>A hash of your YtAuto access token and the names of the computers you connect.</li>
      </ul>
      <h3>Google / YouTube data — only after you choose &quot;Connect YouTube&quot;</h3>
      <ul>
        <li>An OAuth refresh token for your channel and the permissions you granted.</li>
        <li>Channel information: channel ID, title, description, custom URL, logo and banner image URLs, subscriber, video and view counts.</li>
        <li>Your uploaded videos: video ID, title, description, tags, category, privacy status, schedule, duration, view/like/comment counts and thumbnail URL.</li>
      </ul>
      <p>We request these Google permissions:</p>
      <ul>
        <li><code>youtube.upload</code> — to upload the videos you queued in YtAuto to your channel.</li>
        <li><code>youtube.readonly</code> — to show your channel and videos in YtAuto, check upload status and learn your channel&apos;s style.</li>
        <li><code>youtube.force-ssl</code> — to edit a video&apos;s title, description, tags, privacy or schedule, or delete a video, <b>only when you ask for it</b>.</li>
      </ul>
      <h3>Content you provide</h3>
      <ul>
        <li>Video topics, notes, scripts, titles, prompts, schedules and settings.</li>
        <li>Optional files: ready-made audio, templates, background music, screenshots or recordings for product demo videos, and a short recording of your voice if you use &quot;My voice&quot;.</li>
        <li>Your own Gemini API keys, if you add them — used only for your own requests.</li>
      </ul>
    </>
  ) },
  { id: "use", title: "How we use it", body: (
    <>
      <ul>
        <li>To run the service: keep your topic queue, produce videos on your own computer and upload them to your channel at the time you chose.</li>
        <li>To show your channel, videos and their status inside YtAuto.</li>
        <li>To analyze your channel&apos;s recent videos (title, description and the video itself, via the Google Gemini API using <b>your own</b> API key) so new
          scripts match your channel. The result is stored only in your account.</li>
        <li>To edit or delete a video on your channel when you tell YtAuto to (in the app, or through your own AI assistant connected to your account).</li>
      </ul>
      <p>
        We do <b>not</b> sell your data, use it for advertising, or use Google user data to train general AI models. YtAuto&apos;s use and transfer of information
        received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>,
        including the Limited Use requirements.
      </p>
    </>
  ) },
  { id: "sharing", title: "Who we share it with", body: (
    <>
      <p>Your data is never shown to other YtAuto users. We share it only with the services needed to run YtAuto:</p>
      <ul>
        <li><b>Google</b> (YouTube Data API, Google sign-in, and the Gemini API with your own key) — to upload, read and manage your videos and write scripts.</li>
        <li><b>Supabase</b> (database and file storage) and <b>Vercel</b> (web hosting) — to store your account data and run this website.</li>
        <li><b>Telegram</b> — the app runs inside Telegram.</li>
        <li>Your own computers running the YtAuto desktop app — they receive the jobs and files needed to make your videos.</li>
      </ul>
      <p>We may disclose data if the law requires it.</p>
    </>
  ) },
  { id: "storage", title: "Where it is stored and how it is protected", body: (
    <ul>
      <li>Each account&apos;s data is separated in the database with row-level security; files are stored in a folder for your account only.</li>
      <li>Voice-overs, renders and your voice model are produced on your own computer.</li>
      <li>The YouTube refresh token stays on our server. Your computers receive only short-lived access tokens.</li>
      <li>All connections use HTTPS.</li>
    </ul>
  ) },
  { id: "retention", title: "How long we keep it", body: (
    <ul>
      <li>Data is kept while your account is active.</li>
      <li><b>Disconnect YouTube</b> (Settings → YouTube → Disconnect) deletes the stored Google token immediately. You can also revoke access at{" "}
        <a href="https://myaccount.google.com/permissions">Google Account → Third-party access</a>.</li>
      <li>Channel analysis is refreshed when new videos appear and is deleted together with your account.</li>
      <li>Voice samples and audio files can be deleted in the app; ready-made audio is removed automatically after the video is published.</li>
      <li>To delete your whole account and all its data, contact us; we do it within 30 days.</li>
    </ul>
  ) },
  { id: "choices", title: "Your choices", body: (
    <ul>
      <li>See, change or delete your topics, files and settings in the app at any time.</li>
      <li>Disconnect YouTube whenever you like.</li>
      <li>Ask us for a copy of your data, or for its deletion.</li>
    </ul>
  ) },
  { id: "children", title: "Children", body: <p>YtAuto is not directed at children under 13 (or the minimum age in your country), and they should not use it.</p> },
  { id: "changes", title: "Changes to this policy", body: <p>When this policy changes we update this page and the date above. Important changes are also announced in the app.</p> },
  { id: "contact", title: "Contact", body: <p>Questions or requests about privacy: <Contact />.</p> },
];

export default function Privacy() {
  return (
    <LegalShell
      title="Privacy Policy"
      intro="This page explains, in plain English, what information YtAuto collects, why we need it and the choices you have. We never sell your data."
      sections={sections}
    />
  );
}
