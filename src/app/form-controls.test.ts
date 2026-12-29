import { describe, expect, it } from "vitest";
import { EMPTY_ADJUSTMENTS, draftFromAdjustment, parseAdjustment } from "./form-controls";

describe("adjustment drafts", () => {
  it.each([
    [{ kind: "percent", bps: 1000 }, { kind: "percent", value: "10" }],
    [{ kind: "percent", bps: 1250 }, { kind: "percent", value: "12.5" }],
    [{ kind: "fixed", cents: 500 }, { kind: "fixed", value: "5.00" }],
    [{ kind: "fixed", cents: 1234567 }, { kind: "fixed", value: "12345.67" }],
  ] as const)("round-trips %j through the form", (adjustment, draft) => {
    expect(draftFromAdjustment(adjustment, EMPTY_ADJUSTMENTS.surcharge)).toEqual(draft);
    expect(parseAdjustment(draft)).toEqual(adjustment);
  });

  it("shows an empty field for no adjustment", () => {
    expect(draftFromAdjustment(null, EMPTY_ADJUSTMENTS.discount)).toEqual({ kind: "fixed", value: "" });
  });

  it("treats blank and zero as none, and rejects out-of-range values", () => {
    expect(parseAdjustment({ kind: "percent", value: "" })).toBeNull();
    expect(parseAdjustment({ kind: "fixed", value: "0" })).toBeNull();
    expect(parseAdjustment({ kind: "percent", value: "101" })).toBe("invalid");
    expect(parseAdjustment({ kind: "fixed", value: "abc" })).toBe("invalid");
  });
});
