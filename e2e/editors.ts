import type { Browser, BrowserContext } from "@playwright/test";

import { USER_COOKIE, USERS } from "./harness/api.ts";

/**
 * A browser context signed in as a second user of the fixture project. Drafts belong to their
 * user (docs/DESIGN.md §5.5), so a second context of the same user is another device sharing the
 * draft, not another editor; a test of a concurrent commit needs this one.
 */
export async function anotherEditor(
  browser: Browser,
  isolation: { scope: string },
): Promise<BrowserContext> {
  const context = await browser.newContext({
    extraHTTPHeaders: { "x-pagescms-e2e-scope": isolation.scope },
  });
  await context.addCookies([
    {
      name: USER_COOKIE,
      value: USERS[1].uid,
      domain: "127.0.0.1",
      path: "/",
    },
  ]);
  return context;
}
