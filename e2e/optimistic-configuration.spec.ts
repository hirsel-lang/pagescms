import { placeWire, REPO_WIRE, type PlaceWire } from './place-wire'
import { expect, test } from './test'
import { configuration } from './fake-github/seed'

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

test('configuration save survives navigation and rebases later edits', async ({
  page,
}) => {
  await page.goto('/github/pagescms/fixture/main/configuration')
  const editor = page.getByRole('textbox', { name: 'Configuration' })
  await expect(editor).toHaveAttribute('contenteditable', 'true')
  await page.waitForLoadState('networkidle')
  await editor.fill(`# Submitted\n${configuration}`)
  const held = holdCall()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const route = held
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
  await expect(editor).toHaveAttribute('contenteditable', 'true')
  await editor.press('ControlOrMeta+Home')
  await editor.press('Shift+End')
  await editor.pressSequentially('# Later edit')
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Local drafts' })).toContainText(
    'Configuration',
  )
  await page
    .getByRole('list', { name: 'Local drafts' })
    .getByRole('link', { name: 'Configuration', exact: true })
    .click()
  await expect(editor).toContainText('# Later edit')
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await route.continue()
  await expect(
    page.getByText('Configuration saved', { exact: true }),
  ).toBeVisible()
  await page.reload()
  await page
    .getByRole('list', { name: 'Local drafts' })
    .getByRole('link', { name: 'Configuration', exact: true })
    .click()
  await expect(editor).toContainText('# Later edit')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(
    page.getByText('Configuration saved', { exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(editor).toContainText('# Later edit')
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
})
