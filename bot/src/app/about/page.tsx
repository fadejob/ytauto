import type { Metadata } from "next";
import Landing from "@/components/legal/Landing";

export const metadata: Metadata = {
  title: "YtAuto — Type a topic. Get a published YouTube video.",
  description: "YtAuto writes, narrates, edits and publishes YouTube videos to your channel on schedule. You only choose the topic.",
};

export default function About() {
  return <Landing />;
}
