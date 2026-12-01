import { placeWire, REPO_WIRE } from './place-wire'
import { expect, test } from './test'

test.setTimeout(60_000)
test('a destination opened while a move is pending shows the moved file once it commits', async ({
  page,
}) => {
  const wire = await placeWire(page, REPO_WIRE)
  await page.goto('/github/pagescms/fixture/main/media/default')
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible({
    timeout: 30_000,
  })
  await page.waitForLoadState('networkidle')
  const pendingWrite = wire.intercept()
  const source = page.locator('[data-media-path="public/images/hero.svg"]')
  const destination = page.locator('[data-media-path="public/images/Library"]')
  const from = (await source.boundingBox())!
  const to = (await destination.boundingBox())!
  await source.hover()
  await page.mouse.down()
  await page.mouse.move(
    from.x + from.width / 2 + 12,
    from.y + from.height / 2,
    { steps: 2 },
  )
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 12,
  })
  await expect(destination).toHaveAttribute('data-drop-active', 'true')
  await page.mouse.up()
  // dnd-kit briefly suppresses clicks after dropping a pointer drag.
  await expect(async () => {
    await page.getByRole('button', { name: 'Library', exact: true }).click()
    await expect(page).toHaveURL(/path=public%2Fimages%2FLibrary/, {
      timeout: 250,
    })
  }).toPass({ timeout: 5_000 })
  await expect(page.getByText('nested.svg', { exact: true })).toBeVisible()
  pendingWrite.forward()
  await expect(page.getByText('File moved', { exact: true })).toBeVisible()
  await expect(page.getByText('hero.svg', { exact: true })).toBeVisible()
  await expect(page.getByText('nested.svg', { exact: true })).toBeVisible()
})
