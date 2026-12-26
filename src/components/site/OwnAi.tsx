"use client";

import { useEffect, useState } from "react";
import type { AppConfig } from "@/lib/types";
import { Button } from "../ui";

export const OWN_AI = { chatgpt: "ChatGPT plan", openrouter: "OpenRouter account" } as const;

const LINK = "press inline-flex min-h-11 items-center justify-center rounded-full border-2 border-ink/80 bg-card px-5 font-semibold no-underline! hover:bg-pad";

export async function disconnectAi(): Promise<boolean> {
  const r = await fetch("/api/ai", { method: "DELETE" }).catch(() => null);
  return !!r?.ok;
}

/** Sign in with an AI account you already have, so the listener runs on it. */
export default function OwnAi() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [error, setError] = useState(false);
  const load = () =>
    fetch("/api/config")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => {});
  useEffect(() => void load(), []);
  if (!config) return <div className="min-h-40" />;

  const { linked, chatgpt } = config.ownAi;
  if (linked)
    return (
      <>
        <p>
          <strong>The listener is running on your {OWN_AI[linked]}</strong> in this browser. Our daily limit doesn&apos;t apply; yours does.
          {linked === "chatgpt" && " Drawings can't be sent this way, so the Draw button is hidden."}
        </p>
        <Button onClick={async () => ((await disconnectAi()) ? load() : setError(true))}>Disconnect</Button>
        {error && (
          <p role="alert" className="text-red">
            That didn&apos;t work. Try again.
          </p>
        )}
      </>
    );
  // Plain links, not <Link>: prefetching one would start a sign-in.
  /* eslint-disable @next/next/no-html-link-for-pages */
  return (
    <ul className="grid gap-5">
      {chatgpt && (
        <li>
          <a href="/api/ai/connect/chatgpt" className={LINK}>
            Continue with ChatGPT
          </a>
          <p className="mt-2">Uses the plan you already pay for. ChatGPT decides which plans can do this and how much you can use, and asks you first.</p>
        </li>
      )}
      <li>
        <a href="/api/ai/connect/openrouter" className={LINK}>
          Continue with OpenRouter
        </a>
        <p className="mt-2">
          A free account that reaches models from many companies. It starts on free models, which have a daily limit. Some free models may keep what you send, so check{" "}
          <a href="https://openrouter.ai/settings/privacy" rel="noreferrer">
            your privacy settings there
          </a>
          .
        </p>
      </li>
    </ul>
  );
  /* eslint-enable @next/next/no-html-link-for-pages */
}
