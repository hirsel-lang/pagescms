import { randomUUID } from "node:crypto";
import { test as base, expect } from "@playwright/test";

// Each test has its own scope: the `x-pagescms-e2e-scope` header the fake GitHub keeps
// separate state by. The dev Repo is one store for the whole run (e2e/harness), so tests run
// in one worker, and each starts from the fixture's files with no drafts, visits, action runs
// or activity (`/api/e2e/reset`).
export const test = base.extend<{
  isolation: { scope: string };
  /** The GitHub token the fake GitHub sees for the signed-in user (it picks the fixture's accounts by token). */
  githubToken: string | undefined;
}>({
  githubToken: [undefined, { option: true }],
  isolation: [
    async ({ playwright, baseURL }, use) => {
      const api = await playwright.request.newContext({ baseURL });
      const reset = await api.post("/api/e2e/reset");
      if (!reset.ok()) throw new Error(`e2e reset: ${reset.status()} ${await reset.text()}`);
      await api.dispose();
      await use({ scope: randomUUID() });
    },
    { auto: true },
  ],
  extraHTTPHeaders: async ({ isolation, githubToken }, use) => {
    await use({
      "x-pagescms-e2e-scope": isolation.scope,
      ...(githubToken ? { "x-pagescms-e2e-github-token": githubToken } : {}),
    });
  },
});
export { expect };
