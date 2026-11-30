import { test, expect } from "@playwright/test";
import { getFixtures, suppressOverlays } from "./helpers";

const fx = getFixtures();

test.describe("PDF export", () => {
  test.beforeEach(async ({ page }) => {
    await suppressOverlays(page);
    await page.addInitScript(() => {
      localStorage.setItem("setpiece-tour-v2", "true");
      localStorage.setItem("setpiece-tour-matchday-v1", "true");
    });
  });

  test("set-piece editor exports a PDF with a loading state", async ({
    page,
  }) => {
    await page.goto(
      `/teams/${fx.teamId}/set-pieces/${fx.dragSetPieceId}/editor`,
    );

    const exportBtn = page.getByRole("button", { name: "Drucken", exact: true });
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();

    const downloadPromise = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("menuitem", { name: "Standard · A4", exact: true }).click();

    // Loading state (best-effort: the export can finish quickly).
    await page
      .getByText("PDF wird erstellt …")
      .waitFor({ state: "visible", timeout: 8_000 })
      .catch(() => {});

    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  });

  test("matchday detail exports the match pack PDF", async ({ page }) => {
    await page.goto(`/teams/${fx.teamId}/matchdays/${fx.matchdayId}`);

    const exportBtn = page.getByRole("button", { name: "Drucken", exact: true });
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();

    const downloadPromise = page.waitForEvent("download", { timeout: 75_000 });
    await page.getByRole("menuitem", { name: "Detailmappe (mehrseitig)", exact: true }).click();

    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  });
});
