import type { Metadata } from "next";
import Notebook from "@/components/notebook/Notebook";
import { Page } from "@/components/site/Chrome";

export const metadata: Metadata = { title: "Notebook", description: "What you've explained, what's still loose, and when to try it again." };

export default function NotebookPage() {
  return (
    <Page title="Notebook">
      <Notebook />
    </Page>
  );
}
