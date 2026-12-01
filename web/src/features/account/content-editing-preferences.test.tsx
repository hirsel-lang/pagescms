// @vitest-environment jsdom
import { TestI18n } from '#/i18n/test-provider'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import {
  AccountPreferencesContext,
  useLiveAccountPreferences,
} from './use-account-preferences'
import { ContentEditingPreferences } from './content-editing-preferences'
import { toast } from '#/lib/notifications'
import type { Root } from 'react-dom/client'

// The Directory as the page sees it: the `account_settings` view's state and
// `account.preferences`, with no call left unanswered.
const api = vi.hoisted(() => ({
  view: { status: 'pending' } as Record<string, unknown>,
  save: vi.fn(),
}))
const settings = (tag: string) => ({
  status: 'ready',
  value: { preferences: { new_translations: { tag } } },
  subscription: {},
})
vi.mock('#/place', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDirectoryView: () => api.view,
  usePendingDirectoryCalls: () => [],
  useDirectoryCall: (name: string) => ({
    busy: false,
    run: async (args: {
      preferences: { new_translations: { tag: string } }
    }) => {
      if (name !== 'account.preferences') return { ok: true, value: undefined }
      await api.save(args)
      api.view = settings(args.preferences.new_translations.tag)
      return { ok: true, value: undefined }
    },
  }),
}))
// The preferences half of `AccountProviders`, without the session it also reads.
function Preferences({ children }: { children: ReactNode }) {
  return (
    <AccountPreferencesContext value={useLiveAccountPreferences()}>
      {children}
    </AccountPreferencesContext>
  )
}
let root: Root
beforeEach(() => {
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
  api.view = settings('Ask')
  api.save.mockResolvedValue(undefined)
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})
async function render() {
  await act(async () =>
    root.render(
      <TestI18n>
        <Preferences>
          <ContentEditingPreferences />
        </Preferences>
      </TestI18n>,
    ),
  )
}
async function choose(value: string) {
  await act(async () =>
    document.querySelector<HTMLElement>('#editing-translation')!.click(),
  )
  const option = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((item) => item.textContent.includes(value))!
  await act(async () => option.click())
}
it('saves editing choices to the Directory', async () => {
  const success = vi.spyOn(toast, 'success')
  await render()
  await choose('Start blank')
  expect(success).toHaveBeenCalledExactlyOnceWith(
    'Content editing preferences saved',
  )
  expect(api.save).toHaveBeenCalledExactlyOnceWith({
    preferences: { new_translations: { tag: 'Blank' } },
  })
  await render()
  expect(document.querySelector('#editing-translation')?.textContent).toContain(
    'Start blank',
  )
})
it('keeps the previous setting and reports one error when persistence fails', async () => {
  const error = vi.spyOn(toast, 'error')
  api.save.mockRejectedValueOnce(new Error('Unavailable'))
  await render()
  await choose('Copy current language')
  expect(document.querySelector('#editing-translation')?.textContent).toContain(
    'Ask every time',
  )
  expect(error).toHaveBeenCalledOnce()
})

it('does not show defaults until preferences are loaded', async () => {
  api.view = { status: 'pending' }
  await render()
  const control = document.querySelector<HTMLButtonElement>(
    '#editing-translation',
  )!
  expect(control.disabled).toBe(true)
  expect(control.textContent).toContain('Loading…')
  expect(control.textContent).not.toContain('Ask every time')
  api.view = settings('Blank')
  await render()
  expect(control.disabled).toBe(false)
  expect(control.textContent).toContain('Start blank')
})
