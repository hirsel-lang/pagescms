import type { Browser, BrowserContext } from "@playwright/test";

/**
 * A browser context signed in as a second user of the fixture project. Drafts belong to their
 * user (docs/DESIGN.md §5.5), so a second context of the same user is another device sharing the
 * draft, not another editor; a test of a concurrent commit needs this one.
 */
export async function anotherEditor(
  browser: Browser,
  isolation: { scope: string },
): Promise<BrowserContext> {
  void browser;
  void isolation;
  throw new Error(
    "anotherEditor needs the M0 dev Repo fixture: a second signed-in user of pagescms/fixture",
  );
}
