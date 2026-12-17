import { describe, expect, it } from "vitest";
import { currentPeriod, usageLimitsFor } from "@/server/models/usage";

describe("usage limits", () => {
  it("defaults to no hard cap for all roles", () => {
    for (const role of ["user", "power_user", "admin"] as const) {
      expect(usageLimitsFor(role)).toEqual({
        monthlyRequests: null,
        monthlyTokens: null,
      });
    }
  });

  it("returns copies so callers cannot mutate shared policy", () => {
    const first = usageLimitsFor("user");
    first.monthlyRequests = 1;
    expect(usageLimitsFor("user").monthlyRequests).toBeNull();
  });

  it("formats the current period as YYYY-MM", () => {
    expect(currentPeriod(new Date("2026-12-16T12:00:00Z"))).toBe("2026-12");
    expect(currentPeriod(new Date("2027-01-01T00:00:00Z"))).toBe("2027-01");
  });
});