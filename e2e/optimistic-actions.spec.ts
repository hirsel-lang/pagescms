import { placeWire, REPO_WIRE, type PlaceWire } from './place-wire'
import { expect, test } from './test'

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

test('workflow dispatch survives navigation and prevents another dispatch until acknowledged', async ({
  page,
}) => {
  await page.goto('/github/pagescms/fixture/main/file/groups')
  await page.waitForLoadState('networkidle')
  const held = holdCall()
  await page
    .getByRole('button', { name: 'Run immediately', exact: true })
    .click()
  const route = held
  await page.getByRole('link', { name: 'Actions', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Run', exact: true }),
  ).toBeDisabled()
  await route.continue()
  await expect(
    page.getByRole('button', { name: 'Run', exact: true }),
  ).toBeEnabled()
  await expect(page.getByRole('table')).toContainText('immediate-test')
})

test('a dispatch confirmation can be closed while the workflow request finishes in the background', async ({
  page,
}) => {
  await page.goto('/github/pagescms/fixture/main/file/groups')
  await page.waitForLoadState('networkidle')
  await page
    .getByRole('button', { name: 'Confirm workflow', exact: true })
    .click()
  const held = holdCall()
  const dialog = page.getByRole('alertdialog', {
    name: 'Deploy site?',
    exact: true,
  })
  await dialog.getByRole('button', { name: 'Deploy', exact: true }).click()
  const route = held
  const deploy = dialog.getByRole('button', { name: 'Deploy', exact: true })
  await expect(deploy).toBeDisabled()
  await expect(deploy).toHaveAttribute('aria-busy', 'true')
  await expect(deploy.locator('[data-slot="spinner"]')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('link', { name: 'Actions', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Run', exact: true }),
  ).toBeDisabled()
  await route.continue()
  await expect(
    page.getByRole('button', { name: 'Run', exact: true }),
  ).toBeEnabled()
  await expect(page.getByRole('table')).toContainText('confirmed-test')
})
