import "server-only";
import type { CurrentUser } from "@/auth";
import { config } from "./config";
import { ApiError, rateLimit, tooMany } from "./http";
import { ensureAnonId, resolveIdentity, subjectKeys, type Identity } from "./identity";
import { consume, subjectOf, type QuotaBucket, type UsageState } from "./quota";

/** Runs paid work, refunding the charge if it throws. */
export async function refundOnError<T>(refund: (() => Promise<void>) | undefined, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    // A failed refund must not hide the error the user needs to see.
    await refund?.().catch((e) => console.error("[quota] refund failed", e));
    throw err;
  }
}

type BurstName = keyof typeof config.limits.burst;

/** Resolves the caller and applies the endpoint's burst limit (per account/cookie and per IP). */
export async function guard(request: Request, burst: BurstName): Promise<Identity> {
  const identity = await resolveIdentity(request);
  rateLimit(burst, config.limits.burst[burst], subjectKeys(identity));
  return identity;
}

/** Like `guard`, for endpoints that only exist for signed-in users. */
export async function requireUser(request: Request, burst: BurstName): Promise<CurrentUser> {
  const { user } = await guard(request, burst);
  if (!user) throw new ApiError(401, "unauthenticated", "Not signed in.");
  return user;
}

const DAILY_MESSAGE = "You've reached today's free limit.";

/**
 * Charges one unit of a daily bucket, issuing the anonymous cookie first if needed. Call `refund`
 * if the paid work fails before anything reaches the user.
 */
export async function charge(
  request: Request,
  identity: Identity,
  bucket: QuotaBucket,
  opts: { llm: boolean },
): Promise<{ usage: UsageState; refund: () => Promise<void> }> {
  if (!identity.user) await ensureAnonId(identity, request);
  const res = await consume(bucket, subjectOf(identity), opts);
  if (res.ok) return { usage: res.usage, refund: res.refund };
  if (res.scope === "global") throw tooMany(Math.min(res.retryAfterSec, 3600), "busy", "The app is at capacity for today. Please try again later.");
  throw tooMany(res.retryAfterSec, "daily_limit", DAILY_MESSAGE);
}
