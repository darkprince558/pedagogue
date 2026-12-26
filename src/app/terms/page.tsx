import type { Metadata } from "next";
import { Block, Page } from "@/components/site/Chrome";

export const metadata: Metadata = { title: "Terms", description: "The short rules for using Pedagogue." };

export default function TermsPage() {
  return (
    <Page title="Terms" intro={<p>Short, because there isn&apos;t much to agree to.</p>}>
      <Block title="It can be wrong">
        <p>The listener is usually an AI model. It can misunderstand you, miss a mistake or flag something that was right. Check anything that matters against your course material.</p>
      </Block>
      <Block title="Your work is yours">
        <p>You own what you say, write and draw here. We only store and process it to run the app for you.</p>
      </Block>
      <Block title="Follow your school's rules">
        <p>Pedagogue asks questions and won&apos;t write your assignment. Whether you may use a study tool like this for graded work is up to your school.</p>
      </Block>
      <Block title="Don't break it for others">
        <p>Don&apos;t try to get around the limits, attack the service, or use it to harass anyone or generate harmful material. We may block accounts that do.</p>
      </Block>
      <Block title="No guarantees">
        <p>The service is provided as it is. It may change, go down or stop. You can download your notebook at any time.</p>
      </Block>
    </Page>
  );
}
