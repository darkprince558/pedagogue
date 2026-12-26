import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { authEnabled, currentUser, signIn } from "@/auth";
import { config } from "@/server/config";
import { ApiError, rateLimit } from "@/server/http";
import { checkAuthorize, signConsent, type AuthorizeParams } from "@/server/oauth/authorize";
import { ipKeys } from "@/server/oauth/http";
import { describeRedirect, withParams } from "@/server/oauth/redirects";
import { SCOPES } from "@/server/oauth/store";
import { originOf } from "@/server/origin";

export const metadata: Metadata = { title: "Connect an app", robots: { index: false } };

const primary = "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-pen px-4 font-medium text-paper hover:opacity-90";
const secondary = "inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-rule px-4 font-medium text-ink hover:bg-pad";

export default function AuthorizePage({ searchParams }: { searchParams: Promise<AuthorizeParams> }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center px-5 py-10 text-ink">
      <Suspense fallback={<p className="text-soft">Loading…</p>}>
        <Consent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-3 space-y-4">{children}</div>
    </>
  );
}

async function Consent({ searchParams }: { searchParams: Promise<AuthorizeParams> }) {
  await connection();
  const params = await searchParams;
  const requestHeaders = await headers();
  if (!authEnabled) {
    return (
      <Notice title="Accounts aren't set up here">
        <p>This server doesn&apos;t have sign-in, so apps can&apos;t connect to a notebook. The tools that need no account still work.</p>
      </Notice>
    );
  }

  // Sign-in comes first, so only signed-in people can make the server look up an app's details.
  const user = await currentUser();
  if (!user) return <SignIn params={params} />;

  try {
    rateLimit("oauthConsent", config.limits.burst.oauthConsent, { ...ipKeys(requestHeaders), who: `u:${user.id}` });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return (
      <Notice title="Too many tries">
        <p>{err.message}</p>
      </Notice>
    );
  }

  const origin = originOf(requestHeaders);
  const checked = await checkAuthorize(params, origin);
  if (!checked.ok) {
    return (
      <Notice title="This app can't connect">
        <p>{checked.message}</p>
        {checked.error && (
          <p>
            <a
              className="text-pen underline"
              href={withParams(checked.error.redirectUri, { error: checked.error.code, state: checked.error.state, iss: origin })}
            >
              Return to {checked.error.clientName}
            </a>
          </p>
        )}
      </Notice>
    );
  }

  const { client, request } = checked;
  const to = describeRedirect(request.redirectUri);
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Connect {client.name} to your notebook?</h1>
      <p className="mt-2 text-soft">
        Signed in as {user.email ?? user.name ?? "your Google account"}.
      </p>
      <h2 className="mt-6 font-medium">It will be able to</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {request.scopes.map((s) => (
          <li key={s}>{SCOPES[s]}</li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-soft">
        {client.verifiedHost ? (
          <>
            This request comes from <strong className="text-ink">{client.verifiedHost}</strong>.{" "}
          </>
        ) : (
          <>The app chose its own name, so only continue if you started this yourself. </>
        )}
        {to.kind === "web" && (
          <>
            You&apos;ll be sent back to <strong className="text-ink">{to.host}</strong>.
          </>
        )}
        {to.kind === "app" && (
          <>
            You&apos;ll be sent back to the <strong className="text-ink">{to.host}</strong> app on this device.
          </>
        )}
        {to.kind === "this-computer" && (
          <>
            You&apos;ll be sent back to a program running on this computer (<strong className="text-ink">{to.host}</strong>). Only allow this if you just started
            connecting from it.
          </>
        )}
      </p>
      <form method="post" action="/api/oauth/decision" className="mt-6 flex gap-3">
        <input type="hidden" name="request" value={signConsent(user.id, request)} />
        <button name="decision" value="deny" className={secondary}>
          Cancel
        </button>
        <button name="decision" value="allow" className={primary}>
          Allow
        </button>
      </form>
      <p className="mt-4 text-sm text-soft">
        You can disconnect it at any time from{" "}
        <Link href="/connect" className="underline">
          Connect
        </Link>
        .
      </p>
    </>
  );
}

function SignIn({ params }: { params: AuthorizeParams }) {
  const query = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : [v].flat().map((x) => [k, x]))));
  const returnTo = `/oauth/authorize?${query}`;
  async function signInWithGoogle() {
    "use server";
    await signIn("google", { redirectTo: returnTo });
  }
  return (
    <Notice title="Sign in to connect">
      <p>An app wants to connect to your Pedagogue notebook. Sign in first, then you can decide.</p>
      <form action={signInWithGoogle} className="flex">
        <button className={primary}>Sign in with Google</button>
      </form>
    </Notice>
  );
}
