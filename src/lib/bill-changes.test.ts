import { describe, expect, it } from "vitest";
import { type BillChange, applyBillChange, parseBillChange } from "./bill-changes";
import type { BillSnapshot } from "./bill-snapshot";

const BILL = "11111111-1111-4111-8111-111111111111";
const OTHER_BILL = "22222222-2222-4222-8222-222222222222";

const snapshot: BillSnapshot = {
  bill: {
    id: BILL,
    slug: "abcdEFGH12",
    title: "Dinner",
    payerName: "Kehan",
    surcharge: null,
    tax: null,
    discount: null,
    payment: null,
    updatedAt: "2026-12-27T00:00:00+00:00",
  },
  participants: [
    { id: "p-alex", displayName: "Alex", isPaid: false, createdAt: "2026-12-27T00:00:01+00:00" },
    { id: "p-sam", displayName: "Sam", isPaid: false, createdAt: "2026-12-27T00:00:03+00:00" },
  ],
  items: [
    { id: "i-1", name: "Dumplings", priceCents: 1000, position: 0, createdAt: "2026-12-27T00:00:00+00:00" },
    { id: "i-2", name: "Beer", priceCents: 900, position: 1, createdAt: "2026-12-27T00:00:00+00:00" },
  ],
  claims: [{ itemId: "i-1", participantId: "p-alex" }],
};

const claim = (op: BillChange["op"], item_id: string, participant_id: string, bill_id = BILL): BillChange => ({
  table: "item_claims",
  op,
  record: { item_id, participant_id, bill_id },
});

describe("applyBillChange", () => {
  it("adds and removes claims idempotently", () => {
    const added = applyBillChange(snapshot, claim("INSERT", "i-2", "p-sam"));
    expect(added.claims).toHaveLength(2);
    expect(applyBillChange(added, claim("INSERT", "i-2", "p-sam"))).toBe(added);

    const removed = applyBillChange(added, claim("DELETE", "i-1", "p-alex"));
    expect(removed.claims).toEqual([{ itemId: "i-2", participantId: "p-sam" }]);
    expect(applyBillChange(removed, claim("DELETE", "i-1", "p-alex"))).toBe(removed);
  });

  it("inserts participants in join order", () => {
    const next = applyBillChange(snapshot, {
      table: "participants",
      op: "INSERT",
      record: { id: "p-jo", bill_id: BILL, display_name: "Jo", is_paid: false, created_at: "2026-12-27T00:00:02+00:00" },
    });
    expect(next.participants.map((p) => p.displayName)).toEqual(["Alex", "Jo", "Sam"]);
  });

  it("updates a participant in place (mark as paid)", () => {
    const next = applyBillChange(snapshot, {
      table: "participants",
      op: "UPDATE",
      record: { id: "p-sam", bill_id: BILL, display_name: "Sam", is_paid: true, created_at: "2026-12-27T00:00:03+00:00" },
    });
    expect(next.participants.find((p) => p.id === "p-sam")?.isPaid).toBe(true);
    expect(next.participants).toHaveLength(2);
  });

  it("drops a deleted participant's claims", () => {
    const next = applyBillChange(snapshot, {
      table: "participants",
      op: "DELETE",
      record: { id: "p-alex", bill_id: BILL, display_name: "Alex", is_paid: false, created_at: "2026-12-27T00:00:01+00:00" },
    });
    expect(next.participants.map((p) => p.id)).toEqual(["p-sam"]);
    expect(next.claims).toEqual([]);
  });

  it("keeps items ordered by position and drops a deleted item's claims", () => {
    const added = applyBillChange(snapshot, {
      table: "items",
      op: "INSERT",
      record: { id: "i-0", bill_id: BILL, name: "Bread", price_cents: 500, position: 0, created_at: "2026-12-27T00:00:05+00:00" },
    });
    expect(added.items.map((i) => i.id)).toEqual(["i-1", "i-0", "i-2"]);

    const deleted = applyBillChange(added, {
      table: "items",
      op: "DELETE",
      record: { id: "i-1", bill_id: BILL, name: "Dumplings", price_cents: 1000, position: 0, created_at: "2026-12-27T00:00:00+00:00" },
    });
    expect(deleted.items.map((i) => i.id)).toEqual(["i-0", "i-2"]);
    expect(deleted.claims).toEqual([]);
  });

  it("maps bill updates, including adjustments", () => {
    const next = applyBillChange(snapshot, {
      table: "bills",
      op: "UPDATE",
      record: {
        id: BILL,
        slug: "abcdEFGH12",
        title: "Dinner!",
        payer_name: "Kehan",
        surcharge_kind: "percent",
        surcharge_value: 1000,
        tax_kind: "fixed",
        tax_value: 0,
        discount_kind: "fixed",
        discount_value: 500,
        updated_at: "2026-12-27T01:00:00+00:00",
      },
    });
    expect(next.bill).toMatchObject({
      title: "Dinner!",
      surcharge: { kind: "percent", bps: 1000 },
      tax: null,
      discount: { kind: "fixed", cents: 500 },
    });
  });

  it("picks up payment details from a bill update", () => {
    const next = applyBillChange(snapshot, {
      table: "bills",
      op: "UPDATE",
      record: {
        id: BILL,
        slug: "abcdEFGH12",
        title: "Dinner",
        payer_name: "Kehan",
        surcharge_kind: "fixed",
        surcharge_value: 0,
        tax_kind: "fixed",
        tax_value: 0,
        discount_kind: "fixed",
        discount_value: 0,
        payid: "kehan@example.com",
        bank_bsb: null,
        bank_account_number: null,
        bank_account_name: null,
        updated_at: "2026-12-27T01:00:00+00:00",
      },
    });
    expect(next.bill.payment).toEqual({ payId: "kehan@example.com", bank: null });
  });

  it("ignores changes for other bills", () => {
    expect(applyBillChange(snapshot, claim("INSERT", "i-2", "p-sam", OTHER_BILL))).toBe(snapshot);
  });
});

describe("parseBillChange", () => {
  it("accepts a trigger payload and strips unknown fields", () => {
    const parsed = parseBillChange({
      table: "item_claims",
      op: "INSERT",
      record: { item_id: "i-1", participant_id: "p-sam", bill_id: BILL, created_at: "x" },
    });
    expect(parsed).toEqual(claim("INSERT", "i-1", "p-sam"));
  });

  it.each([null, {}, { table: "bill_secrets", op: "INSERT", record: {} }, { table: "items", op: "TRUNCATE", record: {} }])(
    "rejects %j",
    (payload) => {
      expect(parseBillChange(payload)).toBeNull();
    },
  );
});
