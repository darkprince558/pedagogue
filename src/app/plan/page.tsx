import type { Metadata } from "next";
import Planner from "@/components/plan/Planner";
import { Page } from "@/components/site/Chrome";

export const metadata: Metadata = { title: "Plan for an exam", description: "Bring your notes, slides or syllabus, give the date, and get a day-by-day plan of what to explain." };

export default function PlanPage() {
  return (
    <Page title="Plan for an exam" intro={<p>Bring what you have. You&apos;ll get a topic or two to explain each day, with time for each to come back before the exam.</p>}>
      <Planner />
    </Page>
  );
}
