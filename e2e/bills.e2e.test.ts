import { describe, expect, it } from "vitest";
import { checkHostToken, createBill, refreshBill } from "@/app/actions/bills";
import { db } from "@/lib/server/supabase";
import { splitBill } from "@/lib/split";
import { BASE_URL, fetchPage, ok, setupTestBills, snapshotOf } from "./helpers";

// Flow A: creating a bill and the host link.
const bills = setupTestBills();

const FIVE_ITEMS = [
  { name: "Dumplings", priceCents: 2400 },
  { name: "Noodles", priceCents: 1800 },
  { name: "Beer", priceCents: 1000 },
  { name: "Beer", priceCents: 1000 },
  { name: "Rice", priceCents: 400 },
];

describe("createBill", () => {
  it("creates a bill with items and adjustments, storing only the token's hash", async () => {
    const { slug, hostToken, billId, snapshot } = await bills.create("Friday dinner", FIVE_ITEMS, {
      surcharge: { kind: "percent", bps: 1000 },
      discount: { kind: "fixed", cents: 500 },
    });

    expect(snapshot.bill).toMatchObject({
      slug,
      title: "[e2e] Friday dinner",
      payerName: "Kehan",
      surcharge: { kind: "percent", bps: 1000 },
      tax: null,
      discount: { kind: "fixed", cents: 500 },
    });
    expect(snapshot.items.map((i) => [i.name, i.priceCents])).toEqual(FIVE_ITEMS.map((i) => [i.name, i.priceCents]));
    // $66.00 items + $6.60 surcharge - $5.00 discount.
    expect(splitBill({ ...snapshot.bill, ...snapshot }).billTotalCents).toBe(6760);

    const { data: secret } = await db().from("bill_secrets").select("host_token_hash").eq("bill_id", billId).single();
    expect(secret?.host_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(snapshot)).not.toContain(hostToken);
    expect(JSON.stringify(snapshot)).not.toContain(secret!.host_token_hash);
  });

  it("trims the title and payer name", async () => {
    const { slug } = ok(await createBill({ title: "  [e2e] Trimmed  ", payerName: "  Kehan ", items: [{ name: " Rice ", priceCents: 400 }] }));
    bills.track(slug);
    const snapshot = await snapshotOf(slug);
    expect(snapshot.bill).toMatchObject({ title: "[e2e] Trimmed", payerName: "Kehan" });
    expect(snapshot.items[0].name).toBe("Rice");
  });

  it("rejects invalid input with field errors and creates nothing", async () => {
    const result = await createBill({ title: "", payerName: "K", items: [] });
    expect(result).toMatchObject({ ok: false, code: "invalid_input" });
    if (!result.ok) expect(Object.keys(result.fieldErrors ?? {})).toEqual(expect.arrayContaining(["title", "items"]));
  });

  it.each([
    { kind: "percent", bps: 10001 },
    { kind: "fixed", cents: -1 },
    { kind: "fixed", cents: 1.5 },
  ])("rejects the adjustment %j", async (surcharge) => {
    const result = await createBill({ title: "x", payerName: "y", items: [{ name: "a", priceCents: 1 }], surcharge });
    expect(result).toMatchObject({ ok: false, code: "invalid_input" });
  });
});

describe("checkHostToken", () => {
  it("accepts the right token and rejects others", async () => {
    const { billId, hostToken } = await bills.create("Host token");
    const other = await bills.create("Other bill");

    expect(await checkHostToken({ billId, hostToken })).toEqual({ ok: true, data: { isHost: true } });
    expect(await checkHostToken({ billId, hostToken: "A".repeat(43) })).toEqual({ ok: true, data: { isHost: false } });
    // Another bill's host token doesn't work here.
    expect(await checkHostToken({ billId, hostToken: other.hostToken })).toEqual({ ok: true, data: { isHost: false } });
    expect(await checkHostToken({ billId, hostToken: "short" })).toMatchObject({ ok: false, code: "invalid_input" });
  });
});

describe("refreshBill", () => {
  it("returns null for an unknown slug and rejects malformed ones", async () => {
    expect(ok(await refreshBill({ slug: "doesNotExist1" }))).toBeNull();
    expect(await refreshBill({ slug: "bad slug!" })).toMatchObject({ ok: false, code: "invalid_input" });
  });
});

describe.skipIf(!BASE_URL)("rendered pages", () => {
  it("shows the bill without any secrets", async () => {
    const { slug, hostToken, billId } = await bills.create("Rendered", FIVE_ITEMS, { surcharge: { kind: "percent", bps: 1000 } });
    const { data: secret } = await db().from("bill_secrets").select("host_token_hash").eq("bill_id", billId).single();

    const page = await fetchPage(`/b/${slug}`);
    expect(page.status).toBe(200);
    expect(page.html).toContain("[e2e] Rendered");
    expect(page.html).toContain("$72.60");
    expect(page.html).not.toContain(hostToken);
    expect(page.html).not.toContain(secret!.host_token_hash);
    expect(page.html).toContain('content="noindex, nofollow"');
  });

  it("shows the not-found page for unknown and malformed slugs", async () => {
    for (const slug of ["doesNotExist1", "bad-slug!"]) {
      const page = await fetchPage(`/b/${encodeURIComponent(slug)}`);
      // The page streams, so the message arrives inside React's payload rather than as plain HTML.
      expect(page.html).toContain("We couldn't find that bill");
    }
  });

  it("gives chat apps a link preview in the initial <head>", async () => {
    const { slug } = await bills.create("Preview", FIVE_ITEMS);
    // WhatsApp's fetcher reads only the first HTML it gets, before anything streams in.
    const response = await fetch(`${BASE_URL}/b/${slug}`, { headers: { "User-Agent": "WhatsApp/2.24.1 A" } });
    const head = (await response.text()).split("</head>")[0];
    expect(head).toContain('<meta property="og:title" content="[e2e] Preview"/>');
    expect(head).toContain("Paid by Kehan · $66.00");
    expect(head).toMatch(/<meta property="og:image" content="https?:\/\/[^"]+\/b\/[^"]+\/opengraph-image/);

    const image = await fetch(`${BASE_URL}/b/${slug}/opengraph-image`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
  });

  it("sends Referrer-Policy: no-referrer", async () => {
    const page = await fetchPage("/");
    expect(page.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
