import type { AdjustmentKind } from "./database.types";
import type { Adjustment } from "./split";

/** Database columns (kind + value) -> split.ts Adjustment. A zero value means "none". */
export function adjustmentFromColumns(kind: AdjustmentKind, value: number): Adjustment | null {
  if (value === 0) return null;
  return kind === "percent" ? { kind, bps: value } : { kind, cents: value };
}

/** split.ts Adjustment -> database columns. null is stored as a fixed $0.00. */
export function adjustmentToColumns(adjustment: Adjustment | null | undefined): {
  kind: AdjustmentKind;
  value: number;
} {
  if (!adjustment) return { kind: "fixed", value: 0 };
  return adjustment.kind === "percent"
    ? { kind: "percent", value: adjustment.bps }
    : { kind: "fixed", value: adjustment.cents };
}
