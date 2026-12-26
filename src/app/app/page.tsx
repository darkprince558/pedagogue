import type { Metadata } from "next";
import Studio from "@/components/studio/Studio";

export const metadata: Metadata = { title: "Explain something", description: "Pick a topic, pick a listener, and explain it until they get it." };

export default function AppPage() {
  return <Studio />;
}
