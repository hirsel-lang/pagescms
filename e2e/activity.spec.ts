import type { APIRequestContext } from '@playwright/test'

import type { ActivitySeed } from './harness/api.ts'
import { expect, test } from './test'

const overview = '/github/pagescms/fixture/main'
test.setTimeout(60_000)

// Push webhooks are the Directory's (M1); the harness writes their events into the dev Repo's
// feed instead (every test starts from an empty feed, e2e/test.ts).
async function seed(request: APIRequestContext, events: ActivitySeed[]) {
  expect((await request.post('/api/e2e/activity', { data: events })).ok()).toBe(true)
}
async function forget(request: APIRequestContext, path: string) {
  expect((await request.post('/api/e2e/forget', { data: { path } })).ok()).toBe(true)
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => console.error(`[activity browser] ${error.stack}`))
})

test('each Show more appends the next events to the ones shown', async ({ page, request }) => {
  await seed(
    request,
    Array.from({ length: 11 }, (_, index) => ({
      path: `content/posts/retry-${index}.md`,
      atMs: Date.now() - index * 1000,
    })),
  )
  await page.goto(overview)
  const section = page.getByRole('region', { name: 'Activity', exact: true })
  await expect(section.getByRole('listitem')).toHaveCount(5)
  await section.getByRole('button', { name: 'Show more' }).click()
  await expect(section.getByRole('listitem')).toHaveCount(10)
  await section.getByRole('button', { name: 'Show more' }).click()
  await expect(section.getByRole('listitem')).toHaveCount(11)
})

test('activity reveals five events at a time on desktop and mobile', async ({ page, request }) => {
  await seed(
    request,
    Array.from({ length: 23 }, (_, i) => ({
      path: `content/posts/entry-${i}.md`,
      atMs: Date.now() - (23 - i) * 60_000,
    })),
  )
  await page.goto(overview)
  const card = page.getByRole('region', { name: 'Activity', exact: true })
  const list = card.getByRole('list', { name: 'Activity', exact: true })
  await expect(list.getByRole('listitem')).toHaveCount(5)
  await expect(list).toContainText('entry-22.md')
  const more = card.getByRole('button', { name: 'Show more', exact: true })
  for (const count of [10, 15, 20, 23]) {
    await more.click()
    await expect(list.getByRole('listitem')).toHaveCount(count)
  }
  await expect(more).toHaveCount(0)
  await expect(list).toContainText('entry-0.md')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('a successful editor save appears in activity', async ({ page }) => {
  await page.goto(overview)
  await expect(page.getByText('No activity yet')).toBeVisible()
  await page.getByRole('link', { name: 'Posts', exact: true }).click()
  await page.getByRole('link', { name: 'Hello world', exact: true }).click()
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Activity capture test')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  const list = page.getByRole('list', { name: 'Activity', exact: true })
  await expect(list).toContainText('edited Activity capture test')
  await expect(list.getByRole('listitem').first()).toContainText('Playwright Editor')
  await expect(list.getByRole('listitem')).toHaveCount(1)
})

// The feed is a live view: once the last event past the shown ones is gone, Show more goes
// with it instead of offering an empty page.
test('a dropped event past the shown ones keeps the loaded events and ends the feed', async ({
  page,
  request,
}) => {
  await seed(
    request,
    Array.from({ length: 11 }, (_, index) => ({
      path: `content/posts/entry-${index}.md`,
      atMs: Date.now() - index * 1000,
    })),
  )
  await page.goto(overview)
  const card = page.getByRole('region', { name: 'Activity', exact: true })
  await expect(card.getByRole('listitem')).toHaveCount(5)
  await forget(request, 'content/posts/entry-10.md')
  const more = card.getByRole('button', { name: 'Show more', exact: true })
  await more.click()
  await expect(card.getByRole('listitem')).toHaveCount(10)
  await expect(more).toHaveCount(0)
})
