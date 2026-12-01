import { readFile } from "node:fs/promises";
import { expect, test } from "./test";

const entry =
  "/github/pagescms/fixture/main/collection/posts/entry/content/posts/hello.md";
const badgeName = /^Local draft:/;
test.setTimeout(60_000);

for (const width of [320, 390, 1280]) {
  test(`draft recovery stays in its badge popover at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(entry);
    const title = page.getByRole("textbox", { name: "Title", exact: true });
    await expect(title).toHaveValue("Hello world");
    const before = await title.boundingBox();
    await title.fill("Preserve this original draft");
    const badge = page.getByRole("button", { name: badgeName });
    await expect(badge).toHaveText("Draft");
    await expect(badge).toHaveAttribute("data-variant", "secondary");
    const heading = page.locator('[data-slot="breadcrumb-page"]');
    const headingBox = (await heading.boundingBox())!;
    const badgeBox = (await badge.boundingBox())!;
    expect(badgeBox.x - headingBox.x - headingBox.width).toBeGreaterThanOrEqual(
      0,
    );
    expect(
      Math.abs(
        badgeBox.y + badgeBox.height / 2 - headingBox.y - headingBox.height / 2,
      ),
    ).toBeLessThan(2);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const after = await title.boundingBox();
    expect(after!.y).toBe(before!.y);
    await badge.click();
    const normal = page.getByRole("dialog", {
      name: "Local draft",
      exact: true,
    });
    await expect(normal).toContainText(/^Local draftLast saved .+ ago\./);
    await expect(
      normal.getByRole("button", { name: "Download draft" }),
    ).toBeEnabled();
    await page.keyboard.press("Escape");
    // The stored draft outlives the page: after a reload the recovery popover still offers it.
    await page.reload();
    await expect(title).toHaveValue("Preserve this original draft");
    await expect(badge).toBeEnabled();
    await badge.click();
    const recovery = page.getByRole("dialog", {
      name: "Local draft",
      exact: true,
    });
    const box = await recovery.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(15.5);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width - 15.5);
    const download = page.waitForEvent("download");
    await recovery
      .getByRole("button", { name: "Download draft", exact: true })
      .click();
    const path = await (await download).path();
    expect(await readFile(path, "utf8")).toContain(
      "Preserve this original draft",
    );
    await recovery
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    const confirmation = page.getByRole("alertdialog", {
      name: "Discard local draft?",
    });
    await confirmation
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(recovery).toBeVisible();
    await recovery
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    await confirmation
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    await expect(badge).toHaveCount(0);
    await expect(title).toHaveValue("Hello world");
    await page.reload();
    await expect(title).toHaveValue("Hello world");
    await expect(badge).toHaveCount(0);
  });
}
