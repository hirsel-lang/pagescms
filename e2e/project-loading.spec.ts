import { DIRECTORY_WIRE, placeWire } from "./place-wire";
import { expect, test } from "./test";

// The dashboard reads the signed-in user's GitHub accounts and repositories from the
// Directory's views (docs/DESIGN.md §2.4); these tests slow and drop its wire.
test.setTimeout(60_000);

test.describe("with two GitHub accounts", () => {
  test.use({ githubToken: "multi-account-projects-token" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: "fixture", exact: true }),
    ).toBeVisible();
  });

  test("switching accounts replaces old repositories with skeletons and keeps each account live", async ({
    page,
  }) => {
    const directory = await placeWire(page, DIRECTORY_WIRE);
    await page.reload();
    const projects = page
      .getByRole("heading", { name: "Open a project", exact: true })
      .locator("..");
    await expect(
      projects.getByRole("link", { name: "fixture", exact: true }),
    ).toBeVisible();
    const search = projects.getByPlaceholder("Search by name");
    const loading = projects.getByRole("status", {
      name: "Loading repositories",
    });

    const held = directory.hold();
    await projects.getByRole("button", { name: /pagescms/ }).click();
    await page.getByRole("menuitem", { name: /studio/ }).click();
    await expect(
      projects.getByRole("button", { name: /studio/ }),
    ).toBeEnabled();
    await expect(search).toBeVisible();
    await expect(search).toBeDisabled();
    await expect(loading).toBeVisible();
    await expect(loading).toHaveAttribute("aria-busy", "true");
    await expect(
      projects.getByRole("link", { name: "fixture", exact: true }),
    ).toHaveCount(0);
    await expect(projects.getByText("No repositories available")).toHaveCount(
      0,
    );

    held.release();
    await expect(
      projects.getByRole("link", { name: "studio-project", exact: true }),
    ).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(search).toBeEnabled();

    // Switching back shows the first account at once: its view is still open.
    directory.hold();
    await projects.getByRole("button", { name: /studio/ }).click();
    await page.getByRole("menuitem", { name: /pagescms/ }).click();
    await expect(
      projects.getByRole("link", { name: "fixture", exact: true }),
    ).toBeVisible();
    await expect(
      projects.getByRole("link", { name: "studio-project", exact: true }),
    ).toHaveCount(0);
    await expect(loading).toHaveCount(0);
    expect(directory.opened).toBe(1);
  });

  test("search keeps the selected account rows while loading and across a dropped connection", async ({
    page,
  }) => {
    const directory = await placeWire(page, DIRECTORY_WIRE);
    await page.reload();
    const projects = page
      .getByRole("heading", { name: "Open a project", exact: true })
      .locator("..");
    const fixture = projects.getByRole("link", {
      name: "fixture",
      exact: true,
    });
    const search = projects.getByPlaceholder("Search by name");
    const loading = projects.getByRole("status", {
      name: "Loading repositories",
    });
    await expect(fixture).toBeVisible();

    const held = directory.hold();
    await search.fill("private");
    await expect(fixture).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(projects.getByLabel("Filtering repositories")).toBeVisible();
    await expect(projects.getByRole("list")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(search).toBeEnabled();

    directory.drop();
    held.release();
    await expect(fixture).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(
      projects.getByRole("link", { name: "private-fixture", exact: true }),
    ).toBeVisible();
    await expect(fixture).toHaveCount(0);
    await expect(projects.getByLabel("Filtering repositories")).toHaveCount(0);
    expect(directory.opened).toBe(2);
  });
});

test.describe("with slow installations", () => {
  test.use({ githubToken: "slow-installations-token" });

  test("recent projects render while repository discovery is still loading", async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => {
      localStorage.setItem(
        "latestVisits:playwright-user",
        JSON.stringify([
          {
            owner: "pagescms",
            repo: "recent-only",
            repoId: "42",
            source: "github.com",
            branch: "main",
            timestamp: 1,
          },
        ]),
      );
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("link", { name: "recent-only", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("Loading projects").first()).toBeVisible();
    await expect(page.getByLabel("Loading projects").first()).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "recent-only", exact: true }),
    ).toBeVisible();
  });
});
