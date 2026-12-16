import { expect, test } from "@playwright/test";

test("sign-in page renders without vendor branding", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: /sign in to your workspace/i })).toBeVisible();
  const content = (await page.content()).toLowerCase();
  expect(content).not.toContain("proteus");
});