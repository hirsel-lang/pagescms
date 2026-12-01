// The M0 browser gate (docs/DESIGN.md §6.3): the repository subset of the specs against the
// dev Repo and dev Directory that `hirsel dev` serves (e2e/dev), with the harness of
// e2e/harness standing in for the Directory's `/api` and its side of the Repo's queue.
// Run from web/: `pnpm test:e2e:m0`. HIRSEL names the toolchain's `hirsel` binary.
//
// One worker: every test shares the one dev Repo store, as M0 has one Repo.
import { defineConfig, devices } from '@playwright/test'

import { PORTS } from './harness/ports.ts'

const VITE_PORT = 5391

export default defineConfig({
  testDir: '.',
  testMatch: [
    'repository.spec.ts',
    'repository-mobile-header.spec.ts',
    'missing-collection.spec.ts',
    'collection-language.spec.ts',
    'responsive-tables.spec.ts',
    'field-regressions.spec.ts',
    'editor-warm-navigation.spec.ts',
    'local-drafts.spec.ts',
    'draft-merge.spec.ts',
    'draft-badge.spec.ts',
    'media.spec.ts',
    'media-field-upload.spec.ts',
    'activity.spec.ts',
    'action-dialogs.spec.ts',
    'optimistic-actions.spec.ts',
    'optimistic-configuration.spec.ts',
    'optimistic-content.spec.ts',
    'optimistic-media.spec.ts',
  ],
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${VITE_PORT}`,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec vite dev --host 127.0.0.1 --port ${VITE_PORT} --strictPort`,
    cwd: '../web',
    url: `http://127.0.0.1:${VITE_PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PAGESCMS_API_ORIGIN: `http://127.0.0.1:${PORTS.api}`,
      PAGESCMS_DIRECTORY_ORIGIN: `http://127.0.0.1:${PORTS.directory}`,
      PAGESCMS_REPO_ORIGIN: `http://127.0.0.1:${PORTS.repo}`,
      VITE_DISABLE_UNSAVED_WARNING: 'true',
      VITE_DISABLE_TANSTACK_DEVTOOLS: 'true',
    },
  },
})
