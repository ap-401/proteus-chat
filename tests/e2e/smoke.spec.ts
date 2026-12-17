import { expect, test } from "@playwright/test";

test("sign-in page renders without vendor branding", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  await expect(
    page.getByText(/sign in with your organization's work credentials/i),
  ).toBeVisible();
  const content = (await page.content()).toLowerCase();
  expect(content).not.toContain("proteus");
});

test("sign-in layout fits a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBe(false);
});