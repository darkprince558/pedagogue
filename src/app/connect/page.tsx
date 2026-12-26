import type { Metadata } from "next";
import { Block, Page } from "@/components/site/Chrome";
import { ConnectorUrl, ManageConnections } from "@/components/site/Connections";
import OwnAi from "@/components/site/OwnAi";

export const metadata: Metadata = { title: "Use your own AI", description: "Run Pedagogue on the AI you already have: sign in with your account, or use it inside Claude and other assistants." };

const TRY = [
  "What's due in my Pedagogue notebook? Be a sceptical teenager and make me explain the first one.",
  "Check this working line by line and tell me which step to look at again. Don't fix it for me.",
  "Here's my syllabus. Plan my physics midterm on 14 May in Pedagogue.",
  "Let me explain Kirchhoff's laws to you. When I'm done, save it to my notebook with my exam date, 14 May.",
];

export default function ConnectPage() {
  return (
    <Page
      title="Use the AI you already have"
      intro={<p>Already pay for one, or have a free account? There are two ways to use it here, so you don&apos;t need another subscription.</p>}
    >
      <Block title="Run this site on your account" id="own-ai">
        <p>Sign in, and the listener here uses your allowance instead of ours. We keep the access it gives us encrypted, only this browser can unlock it, and you can disconnect at any time.</p>
        <OwnAi />
      </Block>
      <Block title="Or use Pedagogue inside Claude">
        <p>
          Claude doesn&apos;t let other sites run on your subscription, so it works the other way round: you add Pedagogue to Claude, free plan included. Claude plays the listener, sees what&apos;s
          due, plans for your exam, checks your algebra with the same engine and saves to your notebook.
        </p>
        <p>
          Open <a href="https://claude.ai/customize/connectors" rel="noreferrer">Connectors in Claude</a>, choose Add, then Add custom connector, and paste this address:
        </p>
        <ConnectorUrl />
        <p>Claude opens a page here asking you to approve it. After that it works on your phone as well.</p>
        <p>In Claude Code, run this instead, then type /mcp to sign in:</p>
        <ConnectorUrl template="claude mcp add --transport http pedagogue {url}" />
      </Block>
      <Block title="Other assistants">
        <p>
          Anything that supports remote MCP servers over HTTP can use the same address. Apps that can&apos;t sign in on their own can send a token from the bottom of this page as an{" "}
          <code className="font-mono text-base">Authorization: Bearer</code> header.
        </p>
      </Block>
      <Block title="Then try asking">
        <ul className="grid gap-3">
          {TRY.map((t) => (
            <li key={t} className="rounded-2xl bg-pad px-5 py-4">
              {t}
            </li>
          ))}
        </ul>
      </Block>
      <Block title="What it can and can't do">
        <p>A connected assistant can read your notebook, add explanations, plan for an exam, and tick off loose ends. It can&apos;t see your email address, your saved conversations or your settings.</p>
      </Block>
      <Block title="Your connections">
        <ManageConnections />
      </Block>
    </Page>
  );
}
