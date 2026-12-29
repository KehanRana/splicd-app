import { describe, expect, it } from "vitest";
import { RATE_LIMITS, ipBucket } from "./rate-limit";

describe("ipBucket", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    [" 203.0.113.7 ", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:85a3:8d3:1319:8a2e:370:7348", "2001:db8:85a3:8d3::/64"],
    ["2001:0DB8:85A3:08D3:aaaa::1", "2001:db8:85a3:8d3::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["unknown", "unknown"],
  ])("buckets %j as %j", (ip, bucket) => {
    expect(ipBucket(ip)).toBe(bucket);
  });

  it("puts addresses in the same /64 together", () => {
    expect(ipBucket("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(ipBucket("2001:db8:1:2::9"));
    expect(ipBucket("2001:db8:1:2::9")).not.toBe(ipBucket("2001:db8:1:3::9"));
  });
});

describe("RATE_LIMITS", () => {
  it("has sane rules that fit the database key length", () => {
    for (const [action, rules] of Object.entries(RATE_LIMITS)) {
      for (const rule of rules) {
        expect(rule.limit).toBeGreaterThan(0);
        expect(rule.windowSeconds).toBeGreaterThan(0);
        expect(rule.windowSeconds).toBeLessThanOrEqual(86400); // The cleanup assumes windows of a day or less.
        expect(`${action}:${"f".repeat(32)}:${rule.windowSeconds}`.length).toBeLessThanOrEqual(200);
      }
    }
  });
});
