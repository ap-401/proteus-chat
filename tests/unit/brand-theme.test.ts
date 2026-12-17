import { describe, expect, it } from "vitest";
import {
  contrastingTextColor,
  NEUTRAL_THEME,
  themeToCssVariables,
} from "@/server/models/brand-configuration";

describe("brand theme accessibility", () => {
  it("uses light text on a dark accent", () => {
    expect(contrastingTextColor("#2563eb")).toBe("#ffffff");
  });

  it("uses dark text on a light accent", () => {
    expect(contrastingTextColor("#f5d90a")).toBe("#111827");
    expect(contrastingTextColor("#fff")).toBe("#111827");
  });

  it("falls back to light text for malformed input", () => {
    expect(contrastingTextColor("not-a-color")).toBe("#ffffff");
  });

  it("exposes the computed foreground as a CSS custom property", () => {
    const variables = themeToCssVariables({
      ...NEUTRAL_THEME,
      accent_color: "#ffffff",
    });
    expect(variables["--brand-on-accent"]).toBe("#111827");
  });
});