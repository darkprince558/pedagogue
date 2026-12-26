import type { Metadata } from "next";
import Link from "next/link";
import { Block, Page } from "@/components/site/Chrome";
import { RETENTION_DAYS } from "@/lib/retention";

export const metadata: Metadata = { title: "Privacy", description: "What happens to what you say." };

export default function PrivacyPage() {
  return (
    <Page title="Privacy" intro={<p>What happens to what you say, in plain words.</p>}>
      <Block title="Your voice">
        <p>
          We never store audio. Depending on how this server is set up, speech becomes text in one of three ways. <strong>Deepgram</strong>: audio streams from your browser straight to
          Deepgram. <strong>Your browser</strong>: in Chrome this sends audio to Google, in Safari to Apple. <strong>OpenAI Whisper</strong>: a finished recording passes through our server
          and is discarded once it has been transcribed.
        </p>
        <p>The microphone is only on while the button says so.</p>
      </Block>
      <Block title="Your words, drawings and notes">
        <p>
          When an AI model is connected, your explanation, any notes you paste and any drawing you send go to the provider this server uses (OpenAI or Anthropic), so the listener can reply and
          your wrap-up can be written. To keep replies quick, the app may start on the next question while you&apos;re still talking, so unfinished sentences can be sent too. Drawings
          and pasted notes are never saved on our server.
        </p>
        <p>
          Files you open are read inside your browser and never uploaded. Only if you press &ldquo;Find topics with AI&rdquo; is their text sent to the AI provider, and we don&apos;t keep it. The
          notes for each topic stay in this browser, even when you&apos;re signed in, and go to the provider only while you explain that topic.
        </p>
        <p>Maths steps are checked inside your browser.</p>
      </Block>
      <Block title="If you don't sign in">
        <p>
          Your notebook, settings and any unfinished conversation stay in your browser. Clearing your browser data deletes them. We set one cookie holding a random ID, only to count the free
          daily allowance; that count is deleted after two days.
        </p>
      </Block>
      <Block title="If you sign in with Google">
        <p>
          Google gives us your name, email address and profile picture, which are kept in a signed cookie. Your notebook and conversations are stored in our database so they follow you between
          devices. Conversations are deleted automatically {RETENTION_DAYS} days after you last opened them. Your notebook stays until you remove a topic or delete your account.
        </p>
        <p>
          You can delete <Link href="/sessions">conversations</Link>, <Link href="/notebook">notebook topics</Link>, or your whole account from the{" "}
          <Link href="/sessions">Past conversations</Link> page.
        </p>
        <p>
          After you delete your account we keep a scrambled version of your account ID for a year, so an old device can&apos;t quietly put your notebook back. It holds nothing you wrote.
        </p>
      </Block>
      <Block title="If you use your own AI account">
        <p>
          When you sign in with ChatGPT or OpenRouter, what you say goes to them through our server under your account, and their privacy policy and your settings there apply. We ask for access to
          the AI only, not your name or email. The access they give us is stored encrypted, and the key is held in a cookie in your browser, so our database can&apos;t unlock it by itself. It&apos;s deleted
          when you disconnect, or after 90 days.
        </p>
      </Block>
      <Block title="If you connect an AI assistant">
        <p>
          An assistant you <Link href="/connect">connect</Link> can read your notebook and add to it, and nothing else. It only gets access after you approve it, and you can cut it off at any
          time. What it does with what it reads is covered by that assistant&apos;s own privacy policy.
        </p>
      </Block>
      <Block title="What we don't do">
        <p>No ads. No selling or sharing your data. No third-party analytics or trackers. We don&apos;t train models on what you say.</p>
      </Block>
    </Page>
  );
}
