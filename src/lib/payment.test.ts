import { describe, expect, it } from "vitest";
import {
  formatBsb,
  formatPayId,
  normalizeAccountNumber,
  normalizeBsb,
  normalizePayId,
  paymentFromColumns,
  paymentLines,
  paymentToColumns,
} from "./payment";

describe("normalizePayId", () => {
  it.each([
    ["Kehan@Example.com ", "kehan@example.com"],
    ["0412 345 678", "0412345678"],
    ["0412-345-678", "0412345678"],
    ["+61 412 345 678", "0412345678"],
    ["61412345678", "0412345678"],
    ["51 824 753 556", "51824753556"], // ABN
    ["123 456 789", "123456789"], // ACN
  ])("accepts %j as %j", (input, stored) => {
    expect(normalizePayId(input)).toBe(stored);
  });

  it.each(["", "kehan", "kehan@", "02 9876 5432", "0412 345 67", "01 824 753 556", "1234", "@example.com"])("rejects %j", (input) => {
    expect(normalizePayId(input)).toBeNull();
  });
});

describe("bank details", () => {
  it("normalises BSB and account number", () => {
    expect(normalizeBsb("062-000")).toBe("062000");
    expect(normalizeBsb("06200")).toBeNull();
    expect(normalizeAccountNumber("1234 5678")).toBe("12345678");
    expect(normalizeAccountNumber("123")).toBeNull();
    expect(normalizeAccountNumber("12345678901")).toBeNull();
  });
});

describe("formatting", () => {
  it("formats PayIDs and BSBs for reading", () => {
    expect(formatPayId("0412345678")).toBe("0412 345 678");
    expect(formatPayId("51824753556")).toBe("51 824 753 556");
    expect(formatPayId("123456789")).toBe("123 456 789");
    expect(formatPayId("kehan@example.com")).toBe("kehan@example.com");
    expect(formatBsb("062000")).toBe("062-000");
  });

  it("writes payment lines for the group chat", () => {
    expect(
      paymentLines("Kehan", {
        payId: "0412345678",
        bank: { bsb: "062000", accountNumber: "12345678", accountName: "K Ran" },
      }),
    ).toEqual(["Pay Kehan:", "PayID 0412 345 678", "BSB 062-000 · Acc 12345678 · K Ran"]);
    expect(paymentLines("Kehan", null)).toEqual([]);
  });
});

describe("columns", () => {
  it("round-trips through the database columns", () => {
    const payment = { payId: "kehan@example.com", bank: { bsb: "062000", accountNumber: "12345678", accountName: "K Ran" } };
    expect(paymentFromColumns(paymentToColumns(payment))).toEqual(payment);
  });

  it("is null when nothing is set, and ignores half a bank account", () => {
    expect(paymentFromColumns(paymentToColumns(null))).toBeNull();
    expect(
      paymentFromColumns({ payid: null, bank_bsb: "062000", bank_account_number: null, bank_account_name: null }),
    ).toBeNull();
  });
});
