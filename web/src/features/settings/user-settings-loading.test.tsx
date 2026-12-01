import { TestI18n } from '#/i18n/test-provider'
// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { UserSettings } from './user-settings'

const user = {
  id: 'one',
  name: 'Alice',
  email: 'alice@example.com',
  image: null,
  githubUsername: null,
}
const directory = vi.hoisted(() => ({
  view: { status: 'pending' } as Record<string, unknown>,
}))
vi.mock('#/place', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDirectoryView: () => directory.view,
  useDirectoryCall: () => ({ run: vi.fn(), busy: false }),
}))
vi.mock('#/features/account/directory-session', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAuthentication: () => ({
    user,
    isAdmin: false,
    profileCompleted: true,
    methods: { github: true, email: true, google: false },
  }),
}))
vi.mock('#/components/settings-layout', () => ({
  SettingsLayout: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}))
vi.mock('#/features/account/profile-settings', () => ({
  ProfileSettings: ({ user }: { user: { name: string } }) => (
    <label>
      Profile name
      <input defaultValue={user.name} />
    </label>
  ),
}))
vi.mock('#/features/account/content-editing-preferences', () => ({
  ContentEditingPreferences: () => <p>Independent preferences</p>,
}))
vi.mock('#/features/account/delete-account', () => ({
  DeleteAccount: () => <p>Danger zone</p>,
}))
vi.mock('./settings-navigation', () => ({ accountNavigation: [] }))
let root: Root | undefined
afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
it('reveals independent account sections without waiting for installations and preserves edits when they arrive', async () => {
  directory.view = { status: 'pending' }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const render = () =>
    act(async () =>
      root!.render(
        <TestI18n>
          <UserSettings />
        </TestI18n>,
      ),
    )
  await render()
  expect(document.body.textContent).toContain('Independent preferences')
  const name = document.querySelector<HTMLInputElement>('input')!
  name.value = 'Unsaved name'
  expect(
    document.querySelector<HTMLButtonElement>(
      '[aria-label="GitHub connection actions"]',
    )!.disabled,
  ).toBe(true)
  directory.view = {
    status: 'ready',
    value: {
      preferences: { new_translations: { tag: 'Ask' } },
      language: { tag: 'None' },
      github_connected: false,
      github_available: true,
      app_install_available: false,
      github_manage_url: { tag: 'None' },
      accounts: [],
      shared: [],
    },
  }
  await render()
  expect(
    [...document.querySelectorAll('button')].some(
      (button) => button.textContent === 'Connect',
    ),
  ).toBe(true)
  expect(document.querySelector<HTMLInputElement>('input')!.value).toBe(
    'Unsaved name',
  )
  expect(
    document.querySelector('[aria-label="Loading sign-in methods"]'),
  ).toBeNull()
})
