import { placeWire, REPO_WIRE } from "./place-wire";
import { expect, test } from "./test";

test("breadcrumb navigation within a repository keeps the document and its one Repo connection", async ({
  page,
}) => {
  const repo = await placeWire(page, REPO_WIRE);
  await page.goto(
    "/github/pagescms/fixture/main/collection/posts/entry/content/posts/hello.md",
  );
  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    document.documentElement.setAttribute("data-navigation-marker", "retained"),
  );
  const root = page
    .getByRole("navigation", { name: "breadcrumb" })
    .getByRole("link", { name: "Posts", exact: true });
  let documentRequests = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.resourceType() === "document")
      documentRequests++;
  });
  await expect.poll(() => repo.opened).toBe(1);
  await root.hover();
  await root.click();
  await expect(page).toHaveURL(/\/collection\/posts(?:\?locale=)?$/);
  await expect(page.getByText("Hello world", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-navigation-marker",
    "retained",
  );
  expect(documentRequests).toBe(0);
  await page.getByRole("link", { name: "Edit", exact: true }).first().click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Hello world",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-navigation-marker",
    "retained",
  );
  expect(documentRequests).toBe(0);
  expect(repo.opened).toBe(1);
});

test("entry history loads with five skeleton rows", async ({ page }) => {
  const repo = await placeWire(page, REPO_WIRE);
  await page.goto(
    "/github/pagescms/fixture/main/collection/posts/entry/content/posts/hello.md",
  );
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Hello world",
  );
  repo.delay(500);
  await page
    .getByRole("button", { name: "Entry history", exact: true })
    .click();
  const loading = page.getByRole("status", {
    name: "Loading history",
    exact: true,
  });
  await expect(loading).toBeVisible();
  await expect(loading.locator(":scope > div")).toHaveCount(5);
  await expect(loading.locator('[data-slot="skeleton"]')).toHaveCount(15);
  await expect(
    page.getByRole("menu").getByText("No history found.", { exact: true }),
  ).toBeVisible();
  await expect(loading).toHaveCount(0);
});
