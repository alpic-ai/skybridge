import { expect, type Page, test } from "@playwright/test";

const openPreview = async (page: Page, message: string) => {
  await page.goto("/");
  const tool = page.locator('[data-tool-name="fullscreen-card"]');
  await tool.locator('[data-slot="accordion-trigger"]').click();
  await tool.getByLabel("message").fill(message);
  await tool.getByRole("button", { name: /^run$/i }).click();
  await expect(
    page.frameLocator('iframe[title="html-preview"]').getByText(message),
  ).toBeVisible({ timeout: 45_000 });
};

test.describe("preview of a view that prefers fullscreen", () => {
  test("opens beside the conversation on desktop", async ({ page }) => {
    await openPreview(page, "desktop panel");
    await page.getByRole("button", { name: "preview", exact: true }).click();

    const view = page.locator('iframe[title="html-preview"]');
    const composer = page.getByText("Ask ChatGPT");
    await expect(composer).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Exit fullscreen" }),
    ).toBeVisible();
    const viewBox = await view.boundingBox();
    const composerBox = await composer.boundingBox();
    expect(viewBox?.x).toBeGreaterThan(
      (composerBox?.x ?? 0) + (composerBox?.width ?? 0),
    );

    await page.getByRole("button", { name: "switch to Claude" }).click();
    await page
      .frameLocator('iframe[title="html-preview"]')
      .getByRole("button", { name: "Enter fullscreen" })
      .click();
    await expect(page.getByText("Reply to Claude...")).toBeVisible();
  });

  test("starts as an Open button on ChatGPT mobile", async ({ page }) => {
    await openPreview(page, "mobile launcher");
    await page.getByText("desktop", { exact: true }).click();
    await page.getByRole("button", { name: "preview", exact: true }).click();

    const view = page.locator('iframe[title="html-preview"]');
    const open = page.getByRole("button", { name: "Open e2e-fixture" });
    await expect(open).toBeVisible();
    await expect(view).toBeHidden();

    await open.click();
    const close = page.getByRole("button", { name: "Exit fullscreen" });
    const closeBox = await close.boundingBox();
    const contentBox = await page
      .frameLocator('iframe[title="html-preview"]')
      .getByText("mobile launcher")
      .boundingBox();
    expect(contentBox?.y).toBeGreaterThan(
      (closeBox?.y ?? 0) + (closeBox?.height ?? 0),
    );

    await close.click();
    await expect(open).toBeVisible();
    await expect(view).toBeHidden();
  });
});
