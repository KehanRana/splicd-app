import { describe, expect, it } from "vitest";
import { formatBps, formatCents, parseDollarsToCents, parsePercentToBps } from "./money";

describe("parseDollarsToCents", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["0.05", 5],
    [".5", 50],
    ["12.", 1200],
    ["$1,234.56", 123456],
    [" $9.99 ", 999],
    ["1,000,000", 100000000],
    ["0", 0],
  ])("parses %j as %i cents", (input, cents) => {
    expect(parseDollarsToCents(input)).toBe(cents);
  });

  it.each(["", ".", "$", "-5", "1.234", "12,34", "1,2345", "abc", "1e3", "12.5.0"])("rejects %j", (input) => {
    expect(parseDollarsToCents(input)).toBeNull();
  });

  it("avoids floating-point errors", () => {
    expect(parseDollarsToCents("0.29")).toBe(29); // 0.29 * 100 = 28.999999999999996
    expect(parseDollarsToCents("1.15")).toBe(115);
  });
});

describe("parsePercentToBps", () => {
  it.each([
    ["10", 1000],
    ["10%", 1000],
    ["12.5", 1250],
    ["1.75 %", 175],
    ["0", 0],
  ])("parses %j as %i bps", (input, bps) => {
    expect(parsePercentToBps(input)).toBe(bps);
  });

  it.each(["", "%", "-10", "10.125", "ten"])("rejects %j", (input) => {
    expect(parsePercentToBps(input)).toBeNull();
  });
});

describe("formatting", () => {
  it("formats cents as AUD", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(-150)).toBe("-$1.50");
  });

  it("formats basis points as a percentage", () => {
    expect(formatBps(1000)).toBe("10%");
    expect(formatBps(1250)).toBe("12.5%");
    expect(formatBps(175)).toBe("1.75%");
    expect(formatBps(5)).toBe("0.05%");
  });
});
