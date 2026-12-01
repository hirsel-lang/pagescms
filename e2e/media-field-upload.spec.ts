import type { Route } from '@playwright/test'
import { configuration, initialFiles } from './fake-github/seed.ts'
import { push } from './harness/seam.ts'
import { expect, test } from './test'

test('a completed file upload preserves newer selections and other edited fields', async ({
  page,
}) => {
  await page.goto('/github/pagescms/fixture/main/file/field-parity')
  const removeFirst = page.getByRole('button', {
    name: 'Remove public/images/parity-a.txt',
    exact: true,
  })
  await expect(removeFirst).toBeVisible()
  await page.waitForLoadState('networkidle')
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
  await page.locator('input[type="file"]').setInputFiles({
    name: 'Parity Upload.TXT',
    mimeType: 'text/plain',
    buffer: Buffer.from('upload'),
  })
  const pending = await held
  await removeFirst.click()
  await page.getByLabel('Date', { exact: true }).fill('2026-10-04')
  await pending.continue()
  await page.unroute('**/api/media/**')
  await expect(
    page.getByRole('button', {
      name: 'Remove public/images/parity-upload.txt',
      exact: true,
    }),
  ).toBeVisible()
  await expect(removeFirst).toHaveCount(0)
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(
    '2026-10-04',
  )
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('File saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('button', {
      name: 'Remove public/images/parity-upload.txt',
      exact: true,
    }),
  ).toBeVisible()
  await expect(removeFirst).toHaveCount(0)
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(
    '2026-10-04',
  )
})

test('skipping every upload preserves existing repeated selections in a unique field', async ({
  page,
  request,
}) => {
  // Field parity's `files` made unique, with a selection repeated before it was.
  const parity = configuration.slice(configuration.indexOf('  - name: field-parity'))
  const files = parity.slice(0, parity.indexOf('  - name: selection-controls'))
  const unique = files.replace(
    'multiple: true\n          rename: safe',
    'multiple: true\n          unique: true\n          rename: safe',
  )
  const content = JSON.parse(initialFiles.get('content/field-parity.json')!)
  content.files = ['public/images/parity-a.txt', 'public/images/parity-a.txt']
  await push(request, {
    '.pages.yml': configuration.replace(files, unique),
    'content/field-parity.json': JSON.stringify(content, null, 2),
  })
  await page.goto('/github/pagescms/fixture/main/file/field-parity')
  const original = page.getByRole('button', {
    name: 'Remove public/images/parity-a.txt',
    exact: true,
  })
  await expect(original).toHaveCount(2)
  const file = {
    name: 'hero.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg/>'),
  }
  await page.locator('input[type="file"]').setInputFiles([file, file])
  const dialog = page.getByRole('dialog', { name: '“hero.svg” already exists' })
  await dialog.getByRole('checkbox', { name: 'Apply to All' }).check()
  await dialog.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(
    page.getByText('Uploading 2 of 2 files…', { exact: true }),
  ).toHaveCount(0)
  await expect(original).toHaveCount(2)
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled()
})
