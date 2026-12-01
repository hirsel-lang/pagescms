// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { setupI18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LanguagePreference } from './language-preference'
import { messages } from '#/locales/en/messages.po'
import { toast } from '#/lib/notifications'

const api = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('#/place', () => ({
  useDirectoryCall: () => ({
    run: async (args: unknown) => {
      await api.save(args)
      return { ok: true, value: undefined }
    },
    busy: false,
  }),
}))
let root: ReturnType<typeof createRoot>
let i18n: ReturnType<typeof setupI18n>
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  HTMLElement.prototype.scrollIntoView = vi.fn()
  i18n = setupI18n({ locale: 'en', messages: { en: messages } })
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <input aria-label="Draft" defaultValue="unsaved" />
        <LanguagePreference />
      </I18nProvider>,
    ),
  )
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})
async function chooseFrench(persist = true) {
  await act(async () =>
    document.querySelector<HTMLButtonElement>('#interface-language')!.click(),
  )
  const option = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((node) => node.textContent === 'Français')!
  await act(async () => option.click())
  if (persist)
    await act(async () => {
      // The first switch compiles lazy catalogs; wait for it before tearing down this account.
      await vi.waitFor(() => expect(api.save).toHaveBeenCalledOnce(), {
        timeout: 5000,
      })
    })
}
it('saves and switches in place while retaining sibling input', async () => {
  api.save.mockResolvedValue(undefined)
  const input = document.querySelector<HTMLInputElement>(
    'input[aria-label="Draft"]',
  )!
  input.value = 'changed draft'
  await chooseFrench()
  await vi.waitFor(() => expect(i18n.locale).toBe('fr'))
  expect(api.save).toHaveBeenCalledWith({ language: 'fr' })
  expect(document.querySelector('input[aria-label="Draft"]')).toBe(input)
  expect(input.value).toBe('changed draft')
})
it('keeps the old language and reports persistence failure once', async () => {
  api.save.mockRejectedValue(new Error('Unavailable'))
  const error = vi.spyOn(toast, 'error')
  await chooseFrench()
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce())
  expect(i18n.locale).toBe('en')
})
it('applies an acknowledged account language after navigating away during the save', async () => {
  let finish!: (value: unknown) => void
  api.save.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await chooseFrench()
  await act(async () =>
    root.render(
      <I18nProvider i18n={i18n}>
        <p>Another page</p>
      </I18nProvider>,
    ),
  )
  await act(async () => finish(undefined))
  await vi.waitFor(() => expect(i18n.locale).toBe('fr'))
  expect(document.cookie).toContain('pagescms-language=fr')
})
