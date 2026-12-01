// The harness's test seams (e2e/harness/api.ts), for specs: what happens outside the CMS.
import type { APIRequestContext } from '@playwright/test'

/**
 * Pushes `files` (text, or `null` to remove) to `branch` on the fake GitHub, as someone outside
 * the CMS would, and delivers the push to the dev Repo. Resolves once the Repo mirrored it.
 */
export async function push(
  request: APIRequestContext,
  files: Record<string, string | null>,
  branch = 'main',
) {
  const response = await request.post('/api/e2e/push', { data: { branch, files } })
  if (!response.ok()) throw new Error(`push failed: ${await response.text()}`)
}

/** Pushes `files` to `branch` without the webhook: the Repo sees them only when it next syncs. */
export async function pushUnseen(
  request: APIRequestContext,
  files: Record<string, string | null>,
  branch = 'main',
) {
  const response = await request.post('/api/e2e/push', { data: { branch, files, deliver: false } })
  if (!response.ok()) throw new Error(`push failed: ${await response.text()}`)
}

/** The text of `path` on `branch` of the fake GitHub, or `null`. */
export async function file(request: APIRequestContext, path: string, branch = 'main') {
  const response = await request.get(
    `/api/e2e/file?branch=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}`,
  )
  return ((await response.json()) as { text: string | null }).text
}

/**
 * Parks the next commit the Repo's queue makes (and the queue behind it) on the fake GitHub:
 * `release` lets it commit, `fail` rejects it as GitHub refusing the write would.
 */
export async function holdCommit(request: APIRequestContext) {
  const gate = async (mode: 'hold' | 'release' | 'fail') => {
    const response = await request.post('/api/e2e/commit-gate', { data: { mode } })
    if (!response.ok()) throw new Error(`commit gate failed: ${await response.text()}`)
  }
  await gate('hold')
  return { release: () => gate('release'), fail: () => gate('fail') }
}
