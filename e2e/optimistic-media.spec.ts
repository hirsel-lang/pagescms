import type { Page, Route } from '@playwright/test'
import { placeWire, REPO_WIRE, type PlaceWire } from './place-wire'
import { expect, test } from './test'

const media = '/github/pagescms/fixture/main/media/default'
let wire: PlaceWire
test.beforeEach(async ({ page }) => {
  wire = await placeWire(page, REPO_WIRE)
})
/** Withholds the next Repo call from the Place until `continue` or `abort`. */
function holdCall() {
  const held = wire.intercept()
  return {
    continue: async () => held.forward(),
    abort: async (_reason: 'failed') => held.fail(),
  }
}
/** Holds the next media upload (`PUT /api/media/…`, not a Place call) until released. */
async function holdUpload(page: Page) {
  let receive!: (route: Route) => void
  const held = new Promise<Route>((resolve) => {
    receive = resolve
  })
  let intercepted = false
  await page.route('**/api/media/**', async (route) => {
    if (!intercepted && route.request().method() === 'PUT') {
      intercepted = true
      receive(route)
    } else await route.continue()
  })
  return held
}
test('overview upload continues into its configured media root after leaving Overview', async ({
  page,
}) => {
  await page.goto('/github/pagescms/fixture/main')
  const upload = page
    .getByRole('region', { name: 'Quick links' })
    .getByRole('button', { name: 'Upload Media', exact: true })
  const choose = page.waitForEvent('filechooser', { timeout: 15_000 })
  await upload.click()
  const chooser = await choose
  const held = holdUpload(page)
  await chooser.setFiles({
    name: 'overview-background.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  })
  const route = await held
  await expect(upload).toBeDisabled()
  await page.getByRole('link', { name: 'Media', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Upload', exact: true }),
  ).toBeDisabled()
  await expect(
    page.getByRole('button', {
      name: 'overview-background.svg Uploading…',
      exact: true,
    }),
  ).toBeDisabled()
  await route.continue()
  await page.unroute('**/api/media/**')
  await expect(
    page.getByRole('button', { name: 'Actions for overview-background.svg' }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByText('overview-background.svg', { exact: true }),
  ).toBeVisible()
})

test('rename survives navigation and keeps pending items unavailable until confirmed', async ({
  page,
}) => {
  await page.goto(media)
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Actions for hero.svg' }).click()
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Rename file' })
  await dialog.getByRole('textbox').fill('renamed.svg')
  const held = holdCall()
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click()
  const route = held
  await expect(page.getByText('Renaming…', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Actions for renamed.svg' }),
  ).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await page.getByRole('link', { name: 'Media', exact: true }).first().click()
  await expect(page.getByText('Renaming…', { exact: true })).toBeVisible()
  await route.continue()
  await expect(
    page.getByRole('button', { name: 'Actions for renamed.svg' }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByText('renamed.svg', { exact: true })).toBeVisible()
})
for (const outcome of ['success', 'error'] as const) {
  test(`a pending file move reports its ${outcome} in one toast`, async ({
    page,
  }) => {
    await page.goto(media)
    await page.getByRole('button', { name: 'Actions for hero.svg' }).click()
    await page.getByRole('menuitem', { name: 'Move to…' }).click()
    const dialog = page.getByRole('dialog', { name: 'Move hero.svg' })
    await dialog.getByRole('treeitem', { name: 'Library' }).click()
    const held = holdCall()
    await dialog.getByRole('button', { name: 'Move', exact: true }).click()
    const route = held
    await expect(page.getByText('Moving…', { exact: true })).toBeVisible()
    if (outcome === 'success') await route.continue()
    else await route.abort('failed')
    const toast = page.locator('[data-sonner-toast]')
    await expect(toast).toHaveAttribute('data-type', outcome)
    if (outcome === 'success') await expect(toast).toContainText('File moved')
    await expect(toast).toHaveCount(1)
  })
}

test('failed delete restores only its item after an unrelated upload succeeds', async ({
  page,
}) => {
  await page.goto(media)
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Actions for hero.svg' }).click()
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  const held = holdCall()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  const route = held
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByText('hero.svg', { exact: true })).toHaveCount(0)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'other.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  })
  await expect(
    page.getByRole('button', { name: 'Actions for other.svg' }),
  ).toBeVisible()
  await route.abort('failed')
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible()
  await expect(page.getByText('other.svg', { exact: true })).toBeVisible()
})
test('upload completes in its original folder after navigating elsewhere', async ({
  page,
}) => {
  await page.goto(media)
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  const held = holdUpload(page)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'background.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  })
  const route = await held
  await expect(
    page.getByRole('button', { name: 'Upload', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Actions for background.svg' }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await expect(page.getByText('nested.svg', { exact: true })).toBeVisible()
  await route.continue()
  await page.unroute('**/api/media/**')
  await expect(page.getByText('background.svg', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Media', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Actions for background.svg' }),
  ).toBeVisible()
})

test('pending folder is unavailable and a failed create leaves existing folders intact', async ({
  page,
}) => {
  await page.goto(media)
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'New folder', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'New folder', exact: true })
  await dialog.getByRole('textbox').fill('Pending folder')
  const held = holdCall()
  await dialog
    .getByRole('button', { name: 'Create folder', exact: true })
    .click()
  const route = held
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('button', { name: /Pending folder/ }),
  ).toBeDisabled()
  await expect(
    page.getByRole('button', { name: 'Library', exact: true }),
  ).toBeEnabled()
  await route.abort('failed')
  await expect(
    page.getByRole('button', { name: /Pending folder/ }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Library', exact: true }),
  ).toBeEnabled()
})
