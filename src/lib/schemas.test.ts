import { describe, expect, it } from "vitest";
import { adjustmentFromColumns, adjustmentToColumns } from "./adjustments";
import {
  LIMITS,
  createBillSchema,
  joinBillSchema,
  setClaimSchema,
  slugSchema,
  updateAdjustmentsSchema,
  updateItemSchema,
} from "./schemas";
import { generateSlug, generateToken, hashToken, tokenMatchesHash } from "./server/tokens";

const ID = "8b6b5f1e-2f7a-4c3e-9d1a-3c2b1a0f9e8d";
const TOKEN = generateToken();

describe("createBillSchema", () => {
  const valid = {
    title: "  Friday Dinner  ",
    payerName: "Kehan",
    items: [{ name: "Dumplings", priceCents: 1800 }],
    surcharge: { kind: "percent", bps: 1000 },
  };

  it("accepts a valid bill and trims text", () => {
    const parsed = createBillSchema.parse(valid);
    expect(parsed.title).toBe("Friday Dinner");
    expect(parsed.tax).toBeUndefined();
  });

  it("requires at least one item and caps the count", () => {
    expect(createBillSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    const tooMany = Array.from({ length: LIMITS.maxItems + 1 }, () => ({ name: "x", priceCents: 1 }));
    expect(createBillSchema.safeParse({ ...valid, items: tooMany }).success).toBe(false);
  });

  it("rejects blank or overlong text", () => {
    expect(createBillSchema.safeParse({ ...valid, title: "   " }).success).toBe(false);
    expect(createBillSchema.safeParse({ ...valid, payerName: "x".repeat(41) }).success).toBe(false);
  });

  it.each([12.5, -1, LIMITS.maxCents + 1, "1800"])("rejects price %j", (priceCents) => {
    expect(createBillSchema.safeParse({ ...valid, items: [{ name: "x", priceCents }] }).success).toBe(false);
  });

  it("validates adjustments by kind", () => {
    const withSurcharge = (surcharge: unknown) => createBillSchema.safeParse({ ...valid, surcharge }).success;
    expect(withSurcharge({ kind: "fixed", cents: 500 })).toBe(true);
    expect(withSurcharge(null)).toBe(true);
    expect(withSurcharge({ kind: "percent", bps: 10001 })).toBe(false);
    expect(withSurcharge({ kind: "percent", cents: 500 })).toBe(false);
    expect(withSurcharge({ kind: "bogus", cents: 500 })).toBe(false);
  });
});

describe("payment details", () => {
  const base = { title: "Dinner", payerName: "Kehan", items: [{ name: "x", priceCents: 100 }] };

  it("normalises a PayID and bank account", () => {
    const parsed = createBillSchema.parse({
      ...base,
      payment: { payId: "+61 412 345 678", bank: { bsb: "062-000", accountNumber: "1234 5678", accountName: " K Ran " } },
    });
    expect(parsed.payment).toEqual({
      payId: "0412345678",
      bank: { bsb: "062000", accountNumber: "12345678", accountName: "K Ran" },
    });
  });

  it("rejects a bad PayID, BSB or missing account name", () => {
    const bad = (payment: unknown) => createBillSchema.safeParse({ ...base, payment }).success;
    expect(bad({ payId: "not a payid" })).toBe(false);
    expect(bad({ bank: { bsb: "06200", accountNumber: "12345678", accountName: "K" } })).toBe(false);
    expect(bad({ bank: { bsb: "062000", accountNumber: "12345678", accountName: "  " } })).toBe(false);
    expect(bad(null)).toBe(true);
  });
});

describe("other schemas", () => {
  it("joinBillSchema needs a uuid and a name", () => {
    expect(joinBillSchema.safeParse({ billId: ID, displayName: "Sam" }).success).toBe(true);
    expect(joinBillSchema.safeParse({ billId: "not-a-uuid", displayName: "Sam" }).success).toBe(false);
  });

  it("setClaimSchema needs a well-formed token for the actor's role", () => {
    const base = { billId: ID, itemId: ID, participantId: ID, claimed: true };
    expect(setClaimSchema.safeParse({ ...base, actor: { role: "participant", participantToken: TOKEN } }).success).toBe(true);
    expect(setClaimSchema.safeParse({ ...base, actor: { role: "host", hostToken: TOKEN } }).success).toBe(true);
    expect(setClaimSchema.safeParse({ ...base, actor: { role: "host", participantToken: TOKEN } }).success).toBe(false);
    expect(setClaimSchema.safeParse({ ...base, actor: { role: "participant", participantToken: "short" } }).success).toBe(false);
  });

  it("updateItemSchema needs something to update", () => {
    const base = { billId: ID, hostToken: TOKEN, itemId: ID };
    expect(updateItemSchema.safeParse(base).success).toBe(false);
    expect(updateItemSchema.safeParse({ ...base, priceCents: 0 }).success).toBe(true);
  });

  it("updateAdjustmentsSchema accepts clearing an adjustment", () => {
    expect(updateAdjustmentsSchema.safeParse({ billId: ID, hostToken: TOKEN, discount: null }).success).toBe(true);
  });
});

describe("tokens", () => {
  it("generates slugs that match the slug schema and database check", () => {
    for (let i = 0; i < 100; i++) expect(slugSchema.safeParse(generateSlug()).success).toBe(true);
  });

  it("generates distinct 43-character tokens", () => {
    expect(TOKEN).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(TOKEN);
  });

  it("hashes to lowercase SHA-256 hex and verifies only the right token", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const stored = hashToken(TOKEN);
    expect(tokenMatchesHash(TOKEN, stored)).toBe(true);
    expect(tokenMatchesHash(generateToken(), stored)).toBe(false);
    expect(tokenMatchesHash(TOKEN, "not-hex")).toBe(false);
  });
});

describe("adjustment columns", () => {
  it("round-trips fixed and percent adjustments", () => {
    expect(adjustmentFromColumns("fixed", 500)).toEqual({ kind: "fixed", cents: 500 });
    expect(adjustmentFromColumns("percent", 1000)).toEqual({ kind: "percent", bps: 1000 });
    expect(adjustmentToColumns({ kind: "percent", bps: 1000 })).toEqual({ kind: "percent", value: 1000 });
  });

  it("treats zero as no adjustment", () => {
    expect(adjustmentFromColumns("percent", 0)).toBeNull();
    expect(adjustmentToColumns(null)).toEqual({ kind: "fixed", value: 0 });
  });
});
