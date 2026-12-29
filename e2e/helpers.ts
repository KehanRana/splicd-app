import { createHash } from "node:crypto";
import { type RealtimeChannel, createClient } from "@supabase/supabase-js";
import { afterAll, beforeEach } from "vitest";
import { createBill, refreshBill } from "@/app/actions/bills";
import type { ActionResult } from "@/lib/server/action";
import { ipBucket } from "@/lib/server/rate-limit";
import { db } from "@/lib/server/supabase";
import { E2E_TITLE_PREFIX } from "./global-setup";

/** Set to a running app (e.g. http://localhost:3000 or your Vercel URL) to also check rendered pages. */
export const BASE_URL = process.env.E2E_BASE_URL?.replace(/\/$/, "");

/** Unwraps a successful action result, or fails the test with the action's error. */
export function ok<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(`Expected success, got ${result.code}: ${result.message}`);
  return result.data;
}

/** Outside a request, server actions see the visitor as "unknown". This is that visitor's hashed key. */
const TEST_VISITOR = createHash("sha256").update(ipBucket("unknown")).digest("hex").slice(0, 32);

/**
 * Call once per test file. Resets the test visitor's rate limits before each test and deletes
 * the file's bills afterwards.
 */
export function setupTestBills() {
  const slugs: string[] = [];

  beforeEach(async () => {
    await resetRateLimits();
  });
  afterAll(async () => {
    if (slugs.length) await db().from("bills").delete().in("slug", slugs);
    await resetRateLimits();
  });

  /** Creates a bill through the real action and returns its slug, host token and snapshot. */
  async function create(
    title: string,
    items: Array<{ name: string; priceCents: number }> = [{ name: "Dumplings", priceCents: 1000 }],
    extra: Record<string, unknown> = {},
  ) {
    const { slug, hostToken } = ok(await createBill({ title: `${E2E_TITLE_PREFIX} ${title}`, payerName: "Kehan", items, ...extra }));
    slugs.push(slug);
    const snapshot = ok(await refreshBill({ slug }));
    if (!snapshot) throw new Error(`Bill ${slug} vanished right after creation`);
    return { slug, hostToken, billId: snapshot.bill.id, snapshot };
  }

  return { create, track: (slug: string) => slugs.push(slug) };
}

export async function resetRateLimits() {
  const { error } = await db().from("rate_limits").delete().like("key", `%:${TEST_VISITOR}:%`);
  if (error) throw error;
}

export async function snapshotOf(slug: string) {
  const snapshot = ok(await refreshBill({ slug }));
  if (!snapshot) throw new Error(`Bill ${slug} not found`);
  return snapshot;
}

/** A Supabase client with only the public key: what a browser has. */
export function anonClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type Broadcast = { table: string; op: string; record: Record<string, unknown> };

/**
 * Subscribes to a bill's channel like a friend's phone would. Waits a moment after SUBSCRIBED,
 * because Realtime can drop messages sent in the first instant after subscribing.
 */
export async function listen(billId: string) {
  const client = anonClient();
  const received: Broadcast[] = [];
  const channel: RealtimeChannel = client
    .channel(`bill:${billId}`)
    .on("broadcast", { event: "change" }, ({ payload }) => received.push(payload as Broadcast));
  await new Promise<void>((resolve, reject) =>
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(`Realtime ${status}`));
    }),
  );
  await sleep(1000);

  return {
    received,
    /** Waits until `count` broadcasts match, or gives up after `timeoutMs` and returns what arrived. */
    async waitFor(predicate: (b: Broadcast) => boolean, count = 1, timeoutMs = 5000) {
      const start = Date.now();
      while (received.filter(predicate).length < count && Date.now() - start < timeoutMs) await sleep(100);
      return received.filter(predicate);
    },
    close: () => client.removeChannel(channel),
  };
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Rate-limit windows are aligned to the clock (e.g. every whole minute). If fewer than
 * `neededSeconds` remain in the current window, wait for the next one so a test's hits all
 * land in the same window.
 */
export async function waitForWindowRoom(windowSeconds: number, neededSeconds: number) {
  const intoWindow = (Date.now() / 1000) % windowSeconds;
  const left = windowSeconds - intoWindow;
  if (left < neededSeconds) await sleep(left * 1000 + 250);
}

/** Fetches a rendered page from E2E_BASE_URL. Only call inside tests skipped when BASE_URL is unset. */
export async function fetchPage(path: string) {
  const response = await fetch(`${BASE_URL}${path}`);
  return { status: response.status, headers: response.headers, html: await response.text() };
}
