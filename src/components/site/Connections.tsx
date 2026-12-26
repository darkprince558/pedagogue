"use client";

import { signIn } from "next-auth/react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { AppConfig } from "@/lib/types";
import { Button } from "../ui";

type Item = { id: string; name: string; createdAt: number; lastUsedAt?: number | null };
type Connections = { tokens: Item[]; apps: Item[] };

const never = () => () => {};
const useOrigin = () => useSyncExternalStore(never, () => location.origin, () => "https://your-site.example");

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      className="shrink-0"
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        })
      }
    >
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </Button>
  );
}

/** The connector address for this very site. */
export function ConnectorUrl({ template = "{url}" }: { template?: string }) {
  const text = template.replaceAll("{url}", `${useOrigin()}/api/mcp`);
  return (
    <div className="my-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-ink/80 bg-card p-2 pl-4">
      <code className="min-w-0 flex-1 basis-64 whitespace-pre-wrap break-all font-mono text-base">{text}</code>
      <Copy text={text} />
    </div>
  );
}

export function ManageConnections() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [data, setData] = useState<Connections | null>(null);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/tokens").catch(() => null);
    if (r?.ok) setData(await r.json());
  }, []);
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((c: AppConfig) => {
        setConfig(c);
        if (c.user) void load();
      })
      .catch(() => {});
  }, [load]);

  if (!config) return <div className="min-h-24" />;
  if (!config.auth) return <p>Accounts aren&apos;t set up on this server yet, so assistants can play the listener and check algebra but can&apos;t reach a notebook. Whoever runs it needs to add Google sign-in.</p>;
  if (!config.user)
    return (
      <>
        <p>Sign in to see what&apos;s connected and to create access tokens.</p>
        <Button kind="solid" onClick={() => signIn("google", { redirectTo: "/connect" })}>
          Sign in with Google
        </Button>
      </>
    );

  const create = async () => {
    setError(null);
    const r = await fetch("/api/tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setError(j.error ?? "That didn't work. Try again.");
    setFresh(j.token);
    setName("");
    void load();
  };
  const drop = async (id: string) => {
    const r = await fetch(`/api/tokens?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) setError("That didn't work. Try again.");
    void load();
  };
  const items = [...(data?.apps ?? []), ...(data?.tokens ?? [])];

  return (
    <>
      {items.length > 0 ? (
        <ul className="divide-y-2 divide-rule border-y-2 border-rule">
          {items.map((t) => (
            <li key={t.id} className="flex min-h-14 items-center justify-between gap-3">
              <span className="min-w-0 truncate">
                <strong>{t.name}</strong> <span className="text-soft">since {new Date(t.createdAt).toLocaleDateString()}</span>
              </span>
              <Button kind="plain" onClick={() => drop(t.id)}>
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nothing is connected yet.</p>
      )}
      <h3 className="pt-4 text-xl font-bold">Access tokens</h3>
      <p>Only for tools that can&apos;t sign in by themselves. A token gives full access to your notebook, so treat it like a password.</p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void create();
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="What is this token for?" placeholder="What is it for?" className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-ink/60 bg-card px-3 outline-none focus:border-pen" />
        <Button type="submit" disabled={!name.trim()}>
          Create token
        </Button>
      </form>
      {error && (
        <p role="alert" className="font-semibold text-red">
          {error}
        </p>
      )}
      {fresh && (
        <div className="pop-in rounded-2xl border-2 border-ink/80 bg-card p-4">
          <p className="font-semibold">Copy it now. It won&apos;t be shown again.</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 basis-64 break-all font-mono text-base">{fresh}</code>
            <Copy text={fresh} />
          </div>
        </div>
      )}
    </>
  );
}
