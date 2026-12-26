import type { Metadata } from "next";
import { Block, Page } from "@/components/site/Chrome";
import { ConnectorUrl, ManageConnections } from "@/components/site/Connections";

export const metadata: Metadata = { title: "Connect your assistant", description: "Use Pedagogue inside Claude or any assistant that supports MCP connectors." };

const TRY = [
  "What's due in my Pedagogue notebook? Be a sceptical teenager and make me explain the first one.",
  "Check this working line by line and tell me which step to look at again. Don't fix it for me.",
  "Let me explain Kirchhoff's laws to you. When I'm done, save it to my notebook with my exam date, 14 May.",
];

export default function ConnectPage() {
  return (
    <Page
      title="Use it inside your AI assistant"
      intro={<p>Connect Pedagogue and your assistant can see what&apos;s due, play the listener, check your algebra with the same engine, and put loose ends in your notebook.</p>}
    >
      <Block title="Claude">
        <p>In Claude on the web or desktop, open Settings, then Connectors, choose to add a custom connector, and paste this address:</p>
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
        <p>A connected assistant can read your notebook, add explanations with an exam date, and tick off loose ends. It can&apos;t see your email address, your saved conversations or your settings.</p>
      </Block>
      <Block title="Your connections">
        <ManageConnections />
      </Block>
    </Page>
  );
}
