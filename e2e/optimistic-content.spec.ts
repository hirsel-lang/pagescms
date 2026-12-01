import type { APIRequestContext, Page } from '@playwright/test'
import { placeWire, REPO_WIRE, type PlaceWire } from './place-wire'
import { expect, test } from './test'
import { file, holdCommit } from './harness/seam'

const entry =
  '/github/pagescms/fixture/main/collection/posts/entry/content/posts/hello.md'
const collection = '/github/pagescms/fixture/main/collection/posts'
const title = (page: Page) =>
  page.getByRole('textbox', { name: 'Title', exact: true })
const save = (page: Page) =>
  page.getByRole('button', { name: 'Save', exact: true })
const resumeDraft = (page: Page) =>
  page.getByRole('list', { name: 'Local drafts' }).getByRole('link').first()
const overview = (page: Page) =>
  page.getByRole('link', { name: 'Overview', exact: true })
test.setTimeout(60_000)
let wire: PlaceWire
test.beforeEach(async ({ page }) => {
  wire = await placeWire(page, REPO_WIRE)
})
/** Withholds Repo calls (to `entry`, or all) from the Place until `continue` or `abort`. */
function holdCall(entry?: string) {
  const held = wire.intercept(entry)
  return {
    continue: async () => held.forward(),
    abort: async (_reason: 'failed') => held.fail(),
  }
}
/**
 * Parks the next commit on the fake GitHub until `continue` or `abort`: the Repo answers the
 * save call at once and queues its commit, which is what upstream's slow request was.
 */
async function holdSave(request: APIRequestContext) {
  const gate = await holdCommit(request)
  return { continue: gate.release, abort: async (_reason: 'failed') => gate.fail() }
}
/** Drafts live in the Repo; Overview lists the ones left. */
async function expectNoDrafts(page: Page) {
  await overview(page).click()
  await expect(page.getByRole('list', { name: 'Local drafts' })).toHaveCount(0)
}

test('save continues off-page, preserves immediate later typing, and permits a second save with the new SHA', async ({
  page,
  request,
}) => {
  await page.goto(entry)
  await expect(title(page)).toBeVisible()
  await page.waitForLoadState('networkidle')
  await title(page).fill('Submitted title')
  const held = await holdSave(request)
  await save(page).click()
  const route = held
  await expect(save(page)).toHaveAttribute('aria-busy', 'true')
  await expect(save(page).locator('[data-slot="spinner"]')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
  await expect(title(page)).toBeEditable()
  await title(page).fill('Newer title while saving')
  await overview(page).click()
  await expect(page.getByRole('list', { name: 'Local drafts' })).toContainText(
    'Newer title while saving',
  )
  await resumeDraft(page).click()
  await expect(title(page)).toHaveValue('Newer title while saving')
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
  await overview(page).click()
  await route.continue()
  await expect(page.getByText('File saved', { exact: true })).toBeVisible()
  await page.reload()
  await resumeDraft(page).click()
  await expect(title(page)).toHaveValue('Newer title while saving')
  await expect(save(page)).toBeEnabled()
  await save(page).click()
  await expect(page.getByText('File saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(title(page)).toHaveValue('Newer title while saving')
  await expect(save(page)).toBeDisabled()
})

test('a failed background save retains edits and reports failure when reopened', async ({
  page,
  request,
}) => {
  await page.goto(entry)
  await expect(title(page)).toBeVisible()
  await title(page).fill('Recover failed save')
  const held = await holdSave(request)
  await save(page).click()
  const route = held
  await overview(page).click()
  await route.abort('failed')
  await expect(
    page.getByText(
      'Could not complete the file operation. Your local draft is retained.',
    ),
  ).toBeVisible()
  await resumeDraft(page).click()
  await expect(title(page)).toHaveValue('Recover failed save')
  await expect(save(page)).toBeEnabled()
  await save(page).click()
  await expect(page.getByText('File saved', { exact: true })).toBeVisible()
})

test('background create displays a pending row, then a usable confirmed entry', async ({
  page,
}) => {
  await page.goto(collection)
  await page.getByRole('link', { name: 'New entry', exact: true }).click()
  await title(page).fill('Created in background')
  const held = holdCall('entry/create')
  await page.getByRole('button', { name: 'Create entry', exact: true }).click()
  const route = held
  await page.getByRole('link', { name: 'Posts', exact: true }).first().click()
  await expect(
    page.getByRole('row').filter({ hasText: 'Created in background' }),
  ).toContainText('Creating…')
  await expect(
    page.getByRole('link', { name: 'Created in background', exact: true }),
  ).toHaveCount(0)
  const pendingRow = page
    .getByRole('row')
    .filter({ hasText: 'Created in background' })
  await expect(pendingRow.getByRole('link')).toHaveCount(0)
  await expect(
    pendingRow.getByRole('button', { name: 'Edit', exact: true }),
  ).toBeDisabled()
  await route.continue()
  await expect(page.getByText('File created', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/collection\/posts$/)
  await page
    .getByRole('link', { name: 'Created in background', exact: true })
    .click()
  await expect(title(page)).toHaveValue('Created in background')
  await expectNoDrafts(page)
})

test('renaming an entry migrates unsaved content and its draft SHA', async ({
  page,
}) => {
  await page.goto(entry)
  await expect(title(page)).toBeVisible()
  await title(page).fill('Dirty rename draft')
  await page.getByRole('button', { name: 'Entry actions' }).click()
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename entry' })
  await dialog.getByRole('textbox', { name: 'Filename' }).fill('renamed.md')
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click()
  await expect(page).toHaveURL(/\/entry\/content\/posts\/renamed.md$/)
  await expect(title(page)).toHaveValue('Dirty rename draft')
  await save(page).click()
  await expect(page.getByText('File saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(title(page)).toHaveValue('Dirty rename draft')
  await expectNoDrafts(page)
})

test('failed delete restores the row and keeps its local draft', async ({
  page,
}) => {
  await page.goto(entry)
  await title(page).fill('Draft kept after failed delete')
  await overview(page).click()
  await page
    .getByRole('list', { name: 'Recently visited' })
    .getByRole('link')
    .first()
    .click()
  await page.getByRole('button', { name: 'Entry actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  const held = holdCall('entry/delete')
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  const route = held
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  await page.getByRole('link', { name: 'Posts', exact: true }).first().click()
  await expect(
    page.getByRole('link', { name: 'Hello world', exact: true }),
  ).toHaveCount(0)
  await route.abort('failed')
  await expect(
    page.getByRole('link', { name: 'Hello world', exact: true }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Hello world', exact: true }).click()
  await expect(title(page)).toHaveValue('Draft kept after failed delete')
})

test('confirmed delete removes the matching draft after leaving the editor', async ({
  page,
}) => {
  await page.goto(entry)
  await title(page).fill('Discard only after confirmed delete')
  await page.getByRole('button', { name: 'Entry actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('local draft will also be discarded')
  const held = holdCall('entry/delete')
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  const route = held
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await overview(page).click()
  await route.continue()
  await expect(page.getByText('File deleted', { exact: true })).toBeVisible()
  await expectNoDrafts(page)
  await expect(page).toHaveURL(/\/pagescms\/fixture\/main$/)
})

test('a lost save response reconciles newer edits on reload without another write', async ({
  page,
  request,
}) => {
  await page.goto(entry)
  await expect(title(page)).toBeVisible()
  await title(page).fill('Committed before response was lost')
  // Leaving stores the draft, so the save below is the one call whose reply is lost.
  await overview(page).click()
  await page.goBack()
  await expect(title(page)).toHaveValue('Committed before response was lost')
  // The save reaches the Place and commits; its reply is lost with the connection. Upstream's
  // fetch failed there; the Place client recovers the call's outcome when it reconnects, so the
  // save is not reported failed and the later edit stays a draft.
  const reply = wire.hold()
  await save(page).click()
  await title(page).fill('Later edit retained across reload')
  await overview(page).click()
  wire.drop()
  reply.release()
  await expect
    .poll(() => file(request, 'content/posts/hello.md'))
    .toContain('Committed before response was lost')
  await expect(
    page.getByText(
      'Could not complete the file operation. Your local draft is retained.',
    ),
  ).toHaveCount(0)
  // Leaving the editor completes once the later edit is stored.
  await expect(page).toHaveURL(/\/main$/)
  await page.reload()
  await resumeDraft(page).click()
  await expect(title(page)).toHaveValue('Later edit retained across reload')
  await save(page).click()
  await expect(page.getByText('File saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(title(page)).toHaveValue('Later edit retained across reload')
})

test('delete never discards a draft changed in another tab after submission', async ({
  page,
  context,
}) => {
  await page.goto(entry)
  await title(page).fill('First draft')
  await overview(page).click()
  await resumeDraft(page).click()
  const second = await context.newPage()
  await second.goto(entry)
  await expect(title(second)).toHaveValue('First draft')
  await page.getByRole('button', { name: 'Entry actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  const held = holdCall('entry/delete')
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  const route = held
  await title(second).fill('Newer draft from another tab')
  await expect(title(second)).toHaveValue('Newer draft from another tab')
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click()
  await overview(page).click()
  await route.continue()
  await expect(
    page.getByText('Playwright Editor deleted hello.md from Posts', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(page.getByRole('list', { name: 'Local drafts' })).toContainText(
    'Newer draft from another tab',
  )
  await expect(
    page
      .getByRole('list', { name: 'Local drafts' })
      .getByRole('link', { name: 'Newer draft from another tab', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'Local drafts' }).getByRole('button'),
  ).toHaveCount(0)
})

test('resuming a pending creation opens its confirmed entry when the request completes', async ({
  page,
}) => {
  await page.goto(collection)
  await page.getByRole('link', { name: 'New entry', exact: true }).click()
  await title(page).fill('Resumed pending creation')
  const held = holdCall('entry/create')
  await page.getByRole('button', { name: 'Create entry', exact: true }).click()
  const route = held
  await overview(page).click()
  await resumeDraft(page).click()
  await expect(title(page)).toHaveValue('Resumed pending creation')
  await expect(
    page.getByRole('button', { name: 'Create entry', exact: true }),
  ).toBeDisabled()
  await route.continue()
  await expect(page.getByText('File created', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/collection\/posts\/entry\/content\/posts\//)
  await expect(title(page)).toHaveValue('Resumed pending creation')
})
