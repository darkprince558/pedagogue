import "server-only";
import { cookies } from "next/headers";
import { currentUser, type CurrentUser } from "@/auth";
import { getUsage, incrementUsage } from "./db";

export const FREE_DAILY_TURNS = Number(process.env.FREE_DAILY_TURNS ?? 30);
export const SIGNED_IN_DAILY_TURNS = Number(process.env.SIGNED_IN_DAILY_TURNS ?? 100);

export type UsageState = { used: number; limit: number; signedIn: boolean };

async function usageKey(user: CurrentUser | null): Promise<string> {
  if (user) return user.id;
  const jar = await cookies();
  let anon = jar.get("eb_anon")?.value;
  if (!anon) {
    anon = crypto.randomUUID();
    jar.set("eb_anon", anon, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  return `anon:${anon}`;
}

export async function readUsage(): Promise<UsageState> {
  const user = await currentUser();
  const key = await usageKey(user);
  return { used: getUsage(key), limit: user ? SIGNED_IN_DAILY_TURNS : FREE_DAILY_TURNS, signedIn: !!user };
}

/** Soft cap: counts one listener turn; returns null when the daily limit is already reached. */
export async function consumeTurn(): Promise<UsageState | null> {
  const user = await currentUser();
  const key = await usageKey(user);
  const limit = user ? SIGNED_IN_DAILY_TURNS : FREE_DAILY_TURNS;
  if (getUsage(key) >= limit) return null;
  return { used: incrementUsage(key), limit, signedIn: !!user };
}
