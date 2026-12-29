import { describe, expect, it } from "vitest";
import {
  addItem,
  deleteItem,
  duplicateItem,
  removeParticipant,
  updateAdjustments,
  updateItem,
  updatePayment,
} from "@/app/actions/host";
import { joinBill, setClaim } from "@/app/actions/participants";
import { splitBill } from "@/lib/split";
import { ok, snapshotOf, setupTestBills } from "./helpers";

// FR-7 host controls.
const bills = setupTestBills();

describe("host controls", () => {
  it("refuse a participant's token for every action", async () => {
    const { billId, snapshot } = await bills.create("Host only");
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const asAlex = { billId, hostToken: alex.token };
    const itemId = snapshot.items[0].id;

    for (const result of [
      await addItem({ ...asAlex, name: "Sneaky", priceCents: 1 }),
      await updateItem({ ...asAlex, itemId, priceCents: 1 }),
      await duplicateItem({ ...asAlex, itemId }),
      await deleteItem({ ...asAlex, itemId }),
      await updateAdjustments({ ...asAlex, discount: { kind: "fixed", cents: 100 } }),
      await removeParticipant({ ...asAlex, participantId: alex.participant.id }),
      await updatePayment({ ...asAlex, payment: { payId: "attacker@example.com" } }),
    ]) {
      expect(result).toMatchObject({ ok: false, code: "unauthorized" });
    }
  });

  it("keep duplicates next to the original and add new items at the end", async () => {
    const { slug, billId, hostToken, snapshot } = await bills.create("Order", [
      { name: "Beer", priceCents: 1000 },
      { name: "Chips", priceCents: 800 },
    ]);
    const auth = { billId, hostToken };
    const beer = snapshot.items[0];
    ok(await duplicateItem({ ...auth, itemId: beer.id }));
    ok(await duplicateItem({ ...auth, itemId: beer.id }));
    ok(await addItem({ ...auth, name: "Bread", priceCents: 600 }));
    expect((await snapshotOf(slug)).items.map((i) => i.name)).toEqual(["Beer", "Beer", "Beer", "Chips", "Bread"]);
  });

  it("re-split claims when an item's price changes", async () => {
    const { slug, billId, hostToken, snapshot } = await bills.create("Reprice", [{ name: "Chips", priceCents: 800 }]);
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const itemId = snapshot.items[0].id;
    ok(await setClaim({ billId, itemId, participantId: alex.participant.id, claimed: true, actor: { role: "participant", participantToken: alex.token } }));

    const edited = ok(await updateItem({ billId, hostToken, itemId, name: "Hot chips", priceCents: 950 }));
    expect(edited).toMatchObject({ name: "Hot chips", price_cents: 950, bill_id: billId });
    const snap = await snapshotOf(slug);
    expect(snap.claims).toHaveLength(1);
    expect(splitBill({ ...snap.bill, ...snap }).participants[0].subtotalCents).toBe(950);
  });

  it("change one adjustment without touching the others", async () => {
    const { slug, billId, hostToken } = await bills.create("Adjustments");
    const auth = { billId, hostToken };
    ok(await updateAdjustments({ ...auth, surcharge: { kind: "percent", bps: 1000 } }));
    ok(await updateAdjustments({ ...auth, discount: { kind: "fixed", cents: 200 } }));
    ok(await updateAdjustments({ ...auth, discount: null }));
    expect((await snapshotOf(slug)).bill).toMatchObject({ surcharge: { kind: "percent", bps: 1000 }, tax: null, discount: null });
    expect(await updateAdjustments(auth)).toMatchObject({ ok: false, code: "invalid_input" });
  });

  it("delete items with their claims, but never the last item", async () => {
    const { slug, billId, hostToken, snapshot } = await bills.create("Delete", [
      { name: "Beer", priceCents: 1000 },
      { name: "Chips", priceCents: 800 },
    ]);
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    const [beer, chips] = snapshot.items;
    ok(await setClaim({ billId, itemId: chips.id, participantId: alex.participant.id, claimed: true, actor: { role: "host", hostToken } }));

    ok(await deleteItem({ billId, hostToken, itemId: chips.id }));
    const snap = await snapshotOf(slug);
    expect(snap.items.map((i) => i.id)).toEqual([beer.id]);
    expect(snap.claims).toEqual([]);
    expect(await deleteItem({ billId, hostToken, itemId: beer.id })).toMatchObject({ ok: false, code: "conflict" });
  });

  it("remove a participant and their claims", async () => {
    const { slug, billId, hostToken, snapshot } = await bills.create("Remove person");
    const alex = ok(await joinBill({ billId, displayName: "Alex" }));
    ok(await setClaim({ billId, itemId: snapshot.items[0].id, participantId: alex.participant.id, claimed: true, actor: { role: "host", hostToken } }));

    ok(await removeParticipant({ billId, hostToken, participantId: alex.participant.id }));
    const snap = await snapshotOf(slug);
    expect(snap.participants).toEqual([]);
    expect(snap.claims).toEqual([]);
  });

  it("can't touch another bill's items", async () => {
    const mine = await bills.create("Mine");
    const theirs = await bills.create("Theirs", [
      { name: "Pizza", priceCents: 2000 },
      { name: "Salad", priceCents: 900 },
    ]);
    const auth = { billId: mine.billId, hostToken: mine.hostToken };
    const itemId = theirs.snapshot.items[0].id;

    expect(await updateItem({ ...auth, itemId, priceCents: 1 })).toMatchObject({ ok: false, code: "not_found" });
    expect(await duplicateItem({ ...auth, itemId })).toMatchObject({ ok: false, code: "not_found" });
    expect((await deleteItem({ ...auth, itemId })).ok).toBe(false);
    expect((await snapshotOf(theirs.slug)).items.map((i) => i.priceCents)).toEqual([2000, 900]);
  });
});
