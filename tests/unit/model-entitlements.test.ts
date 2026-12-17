import { describe, expect, it } from "vitest";
import { canUseModel, isModelAvailable, toPublicModel, type Model } from "@/server/models/model";

function model(overrides: Partial<Model> = {}): Model {
  return {
    id: "test/model",
    display_name: "Test Model",
    provider: "test",
    available: true,
    min_role: "user",
    ...overrides,
  };
}

describe("model entitlements", () => {
  it("allows roles at or above the model minimum", () => {
    expect(canUseModel("user", model({ min_role: "user" }))).toBe(true);
    expect(canUseModel("power_user", model({ min_role: "user" }))).toBe(true);
    expect(canUseModel("admin", model({ min_role: "power_user" }))).toBe(true);
    expect(canUseModel("admin", model({ min_role: "admin" }))).toBe(true);
  });

  it("blocks roles below the model minimum", () => {
    expect(canUseModel("user", model({ min_role: "power_user" }))).toBe(false);
    expect(canUseModel("user", model({ min_role: "admin" }))).toBe(false);
    expect(canUseModel("power_user", model({ min_role: "admin" }))).toBe(false);
  });

  it("keeps availability as a separate global switch", () => {
    expect(isModelAvailable(model({ available: true }))).toBe(true);
    expect(isModelAvailable(model({ available: false }))).toBe(false);
    expect(isModelAvailable(null)).toBe(false);
  });

  it("does not expose min_role through the public projection", () => {
    expect(toPublicModel(model({ min_role: "admin" }))).toEqual({
      id: "test/model",
      display_name: "Test Model",
      provider: "test",
    });
  });
});