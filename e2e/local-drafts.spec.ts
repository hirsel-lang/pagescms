import { expect, test } from "./test";
import type { Page } from "@playwright/test";
import { anotherEditor } from "./editors";
import { file, push } from "./harness/seam";
import { placeWire, REPO_WIRE } from "./place-wire";

const entry =
  "/github/pagescms/fixture/main/collection/posts/entry/content/posts/hello.md";
test.setTimeout(60_000);

// The draft is stored in the Repo (docs/DESIGN.md §5.5): another tab of the same user opening the
// same address shows it once the badge reports it stored (behind an open dialog, too).
async function expectDraft(page: Page, text: string) {
  await expect(
    page.getByRole("button", { name: /^Local draft:/, includeHidden: true }),
  ).toBeAttached();
  const other = await page.context().newPage();
  try {
    await other.goto(page.url());
    await expect
      .poll(() =>
        other.evaluate(() =>
          [...document.querySelectorAll<HTMLInputElement>("input, textarea")]
            .map((input) => input.value)
            .concat(
              [...document.querySelectorAll("[contenteditable]")].map(
                (editor) => editor.textContent ?? "",
              ),
            )
            .join("\n"),
        ),
      )
      .toContain(text);
  } finally {
    await other.close();
  }
}

for (const width of [1280, 390]) {
  test(`discarding an editor draft requires confirmation at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(entry);
    await page.waitForLoadState("networkidle");
    const title = page.getByRole("textbox", { name: "Title", exact: true });
    const original = await title.inputValue();
    await title.fill("Keep this until I confirm discard");
    await expectDraft(page, "Keep this until I confirm discard");

    await page.getByRole("button", { name: /^Local draft:/ }).click();
    await page
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    const confirmation = page.getByRole("alertdialog", {
      name: "Discard local draft?",
    });
    await expect(confirmation).toBeVisible();
    await expectDraft(page, "Keep this until I confirm discard");
    await confirmation
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(confirmation).not.toBeVisible();
    await expect(title).toHaveValue("Keep this until I confirm discard");
    await expectDraft(page, "Keep this until I confirm discard");

    await page
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    await confirmation
      .getByRole("button", { name: "Discard draft", exact: true })
      .click();
    await expect(confirmation).not.toBeVisible();
    await expect(title).toHaveValue(original);
    await expect(
      page.getByRole("button", { name: "Save", exact: true }),
    ).toBeDisabled();
    await page.reload();
    await expect(title).toHaveValue(original);
  });
}

test("structured drafts survive reload and successful file saves clear them", async ({
  page,
}) => {
  await page.goto(entry);
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByText("Loading local draft…", { exact: true }),
  ).toHaveCount(0);
  await title.fill("Local recovered title");
  await expectDraft(page, "Local recovered title");
  await expect(
    page.getByRole("img", { name: "Unsaved changes", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await expect(title).toHaveValue("Local recovered title");
  await expectDraft(page, "Local recovered title");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("File saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Local draft:/ })).toHaveCount(
    0,
  );
  await page.reload();
  await expect(title).toHaveValue("Local recovered title");
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
});

test("failed saves keep recoverable content and retry through the original file save", async ({
  page,
}) => {
  await page.goto(entry);
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await page.waitForLoadState("networkidle");
  await title.fill("Keep this after failure");
  await expectDraft(page, "Keep this after failure");
  await page.route("**/*", async (route) => {
    if (["POST", "PATCH", "DELETE"].includes(route.request().method()))
      await route.abort("failed");
    else await route.continue();
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeEnabled();
  await page.unroute("**/*");
  await page.reload();
  await expect(title).toHaveValue("Keep this after failure");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("File saved", { exact: true })).toBeVisible();
});

test("Duplicate creates an independent local draft in the selected file language", async ({
  page,
}) => {
  const base = "/github/pagescms/fixture/main/collection/languages";
  await page.goto(base + "?locale=fr");
  await page.getByRole("button", { name: "Actions for hello.fr.json" }).click();
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(page).toHaveURL(/\/new\?.*draft=/);
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toHaveValue("Bonjour");
  // The copy is the Repo's draft: another tab opening the same address finds it.
  await expectDraft(page, "Bonjour");
  await page.reload();
  await expect(title).toHaveValue("Bonjour");
  await title.fill("Bonjour encore");
  await page.getByRole("button", { name: "Create entry", exact: true }).click();
  await expect(page).toHaveURL(/bonjour-encore\.fr\.json/);
  await page.goto(base + "/entry/content/languages/hello.fr.json");
  await expect(title).toHaveValue("Bonjour");
});

test("Duplicate from the open entry saves two copies with an unchanged primary field", async ({
  page,
}) => {
  const original =
    "/github/pagescms/fixture/main/collection/languages/entry/content/languages/hello.fr.json";
  const wire = await placeWire(page, REPO_WIRE);
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  for (const ending of ["bonjour.fr.json", "bonjour-1.fr.json"]) {
    await page.goto(original);
    await page.getByRole("button", { name: "Entry actions" }).click();
    await page
      .getByRole("menuitem", { name: "Duplicate", exact: true })
      .click();
    await expect(page).toHaveURL(/\/new\?.*draft=/);
    await expect(title).toHaveValue("Bonjour");
    const sourceMode = ending === "bonjour-1.fr.json";
    if (sourceMode)
      await page
        .getByRole("radiogroup", { name: "Body mode" })
        .getByRole("radio", { name: "Source", exact: true })
        .click();
    const body = page.getByRole("textbox", {
      name: sourceMode ? "Body source" : "Body",
      exact: true,
    });
    // The create's calls wait outside the Repo while the form shows it pending.
    const held = wire.intercept();
    await page
      .getByRole("button", { name: "Create entry", exact: true })
      .click();
    try {
      await expect(title).toBeDisabled();
      await expect(title).toHaveCSS("opacity", "0.5");
      await expect(body).toBeDisabled();
      if (!sourceMode)
        await expect(body).toHaveAttribute("contenteditable", "false");
      await expect(body).toHaveCSS("opacity", "0.5");
    } finally {
      held.forward();
    }
    await expect(page).toHaveURL((url) => url.pathname.endsWith("/" + ending));
    await expect(title).toHaveValue("Bonjour");
  }
});

test("the entry menu omits Duplicate when creation is disabled", async ({
  page,
  request,
}) => {
  const config = (await file(request, ".pages.yml"))!;
  const posts = "    path: content/posts\n";
  expect(config).toContain(posts);
  await push(request, {
    ".pages.yml": config.replace(posts, posts + "    operations:\n      create: false\n"),
  });
  await page.goto("/github/pagescms/fixture/main/collection/posts");
  await page.getByRole("button", { name: "Actions for hello.md" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Duplicate" })).toHaveCount(
    0,
  );
});

test("new-entry drafts restore before creation", async ({ page }) => {
  await page.goto("/github/pagescms/fixture/main/collection/posts/new");
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await page.waitForLoadState("networkidle");
  await title.fill("Draft before creation");
  await expectDraft(page, "Draft before creation");
  await page.reload();
  await expect(title).toHaveValue("Draft before creation");
  await page.getByRole("button", { name: "Create entry", exact: true }).click();
  await expect(page).toHaveURL(/\/entry\//);
  await expect(title).toHaveValue("Draft before creation");
});

test("two devices editing one entry share its stored draft", async ({
  page,
  browser,
  context,
  isolation,
}) => {
  // Another context of the same user stands for a second device: no shared browser storage.
  await page.goto(entry);
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await page.waitForLoadState("networkidle");
  await title.fill("Typed on the first device");
  await expect(
    page.getByRole("button", { name: /^Local draft:/ }),
  ).toBeVisible();
  const device = await browser.newContext({
    storageState: await context.storageState(),
    extraHTTPHeaders: { "x-pagescms-e2e-scope": isolation.scope },
  });
  try {
    const second = await device.newPage();
    await second.goto(new URL(entry, page.url()).href);
    const secondTitle = second.getByRole("textbox", {
      name: "Title",
      exact: true,
    });
    await expect(secondTitle).toHaveValue("Typed on the first device");
    await secondTitle.fill("Continued on the second device");
    // The first device has no unsent typing, so the newer revision replaces its text live.
    await expect(title).toHaveValue("Continued on the second device");
    // Typing on both before either sees the other: the later put re-applies at the newer
    // revision instead of being refused, and both converge on it.
    await title.fill("First device again");
    await secondTitle.fill("Second device last");
    await expect(title).toHaveValue("Second device last");
    await page.reload();
    await expect(title).toHaveValue("Second device last");
  } finally {
    await device.close();
  }
});

test("raw content drafts survive reload", async ({ page }) => {
  await page.goto("/github/pagescms/fixture/main/file/raw-code");
  await page.waitForLoadState("networkidle");
  const source = page.getByRole("textbox", {
    name: "Entry source",
    exact: true,
  });
  await source.fill("const draftValue = 42;");
  await expectDraft(page, "const draftValue = 42;");
  await page.reload();
  await expect(source).toHaveText("const draftValue = 42;");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("File saved", { exact: true })).toBeVisible();
});

test("restored drafts require review before replacing a remotely changed field", async ({
  page,
  browser,
  isolation,
}) => {
  await page.goto(entry);
  await page.waitForLoadState("networkidle");
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("My local unsaved edit");
  await expectDraft(page, "My local unsaved edit");
  const otherContext = await anotherEditor(browser, isolation);
  try {
    const other = await otherContext.newPage();
    await other.goto(new URL(entry, page.url()).href);
    await other.waitForLoadState("networkidle");
    const otherTitle = other.getByRole("textbox", {
      name: "Title",
      exact: true,
    });
    await otherTitle.fill("Other editor published this");
    await other.getByRole("button", { name: "Save", exact: true }).click();
    await expect(other.getByText("File saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(title).toHaveValue("My local unsaved edit");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const review = page.getByRole("dialog", {
      name: /Some changes need your review|Your changes are ready to combine|Choose which version to keep/,
    });
    await expect(review).toBeVisible();
    await expect(
      review.getByRole("region", { name: "Title", exact: true }),
    ).toBeVisible();
    await expect(
      review.getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();
    await review.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(title).toHaveValue("My local unsaved edit");
    await other.reload();
    await expect(otherTitle).toHaveValue("Other editor published this");
  } finally {
    await otherContext.close();
  }
});

test("undoing all edits clears the obsolete local draft", async ({ page }) => {
  await page.goto(entry);
  await page.waitForLoadState("networkidle");
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  const original = await title.inputValue();
  await title.fill("An abandoned local edit");
  await expectDraft(page, "An abandoned local edit");
  await title.fill(original);
  // Returning to the branch text discards the stored draft.
  await expect(page.getByRole("button", { name: /^Local draft:/ })).toHaveCount(
    0,
  );
  await page.reload();
  await expect(title).toHaveValue(original);
});

test("a draft based on a missing file cannot overwrite a file that appeared later", async ({
  page,
  browser,
  isolation,
}) => {
  const editor =
    "/github/pagescms/fixture/main/collection/languages/entry/content/languages/hello.ar.json";
  await page.goto(editor);
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await expect(title).toHaveValue("");
  await title.fill("Draft from before the file existed");
  await expectDraft(page, "Draft from before the file existed");

  const other = await anotherEditor(browser, isolation);
  try {
    const publisher = await other.newPage();
    await publisher.goto(new URL(editor, page.url()).href);
    const published = publisher.getByRole("textbox", {
      name: "Title",
      exact: true,
    });
    await published.fill("Published by another editor");
    await publisher.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      publisher.getByText("File saved", { exact: true }),
    ).toBeVisible();
  } finally {
    await other.close();
  }
  await page.reload();
  await expect(title).toHaveValue("Draft from before the file existed");
  // The save conflicts with the file that appeared: the review opens instead of overwriting it.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("dialog", {
      name: /Some changes need your review|Your changes are ready to combine|Choose which version to keep/,
    }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await page
    .getByRole("list", { name: "Local drafts" })
    .getByRole("link")
    .click();
  // The Repo keeps the draft in conflict, so resuming it reopens the review with the draft intact.
  const review = page.getByRole("dialog", { name: "Some changes need your review" });
  await expect(
    review
      .getByRole("group", { name: "Title: Your changes" })
      .getByRole("textbox", { name: "Title" }),
  ).toHaveValue("Draft from before the file existed");
  await page.keyboard.press("Escape");
  await expect(review).toHaveCount(0);
  await expect(title).toHaveValue("Draft from before the file existed");
  await page.getByRole("button", { name: /^Local draft:/ }).click();
  await page
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Discard draft", exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.goto(editor);
  await expect(title).toHaveValue("Published by another editor");
});

test("new entries retain distinct resumable drafts in the same collection", async ({
  page,
}) => {
  const newEntry = "/github/pagescms/fixture/main/collection/posts/new";
  await page.goto(newEntry, { waitUntil: "commit" });
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("First new draft");
  await expect(
    page.getByRole("button", { name: /^Local draft:/ }),
  ).toBeVisible();
  const first = page.url();
  expect(first).toContain("draft=");
  await page.goto(newEntry, { waitUntil: "commit" });
  await title.fill("Second new draft");
  await expect(
    page.getByRole("button", { name: /^Local draft:/ }),
  ).toBeVisible();
  const second = page.url();
  expect(second).not.toBe(first);
  await page.goto(first);
  await expect(title).toHaveValue("First new draft");
  await page.goto(second);
  await expect(title).toHaveValue("Second new draft");
});
