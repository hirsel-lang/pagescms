import { createContext, useContext, useEffect, useState } from 'react'
import { refusalMessage, useDirectoryCall, useDirectoryView } from '#/place'
import type { AccountSettings, NewTranslations } from '#/place/directory-api'
import type { Frozen } from '#/place'
import { notifyError, toast } from '#/lib/notifications'
import type { EditingPreferences } from '#/shared/account-preferences'
import { DirectoryCallError, settled } from './directory-session'

const translationTags = {
  ask: 'Ask',
  blank: 'Blank',
  copy: 'Copy',
} as const satisfies Record<
  EditingPreferences['newTranslations'],
  NewTranslations['tag']
>

export function editingFrom(
  settings: Frozen<AccountSettings>,
): EditingPreferences {
  const tag = settings.preferences.new_translations.tag
  return {
    newTranslations:
      tag === 'Blank' ? 'blank' : tag === 'Copy' ? 'copy' : 'ask',
  }
}

/**
 * The signed-in user's editing preferences: the live `account_settings` view and
 * `account.preferences`, shown at once and rolled back if the Directory refuses.
 * It reads a Directory view, so it runs once directly under the Directory
 * (`AccountProviders`); everything else reads it with `useAccountPreferences`.
 */
export function useLiveAccountPreferences() {
  const view = useDirectoryView('account_settings', undefined)
  const call = useDirectoryCall('account.preferences')
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const settings = view.status === 'ready' ? view.value : undefined
  return {
    editing: settings
      ? editingFrom(settings)
      : { newTranslations: 'ask' as const },
    ready: settings !== undefined,
    canSave: ready && settings !== undefined,
    busy: call.busy,
    fetching: view.status === 'pending',
    error:
      view.status === 'refused'
        ? new DirectoryCallError(refusalMessage(view.refusal), view.refusal)
        : undefined,
    /** A live view needs no retry: the Directory sends the next image itself. */
    retry() {},
    async save(editing: EditingPreferences, successMessage?: string) {
      if (view.status !== 'ready' || call.busy) return false
      const preferences = {
        new_translations: { tag: translationTags[editing.newTranslations] },
      }
      try {
        settled(
          await call.run(
            { preferences },
            {
              optimistic: (projection) =>
                projection.value(view.subscription, {
                  tag: 'Ok',
                  value: { ...(view.value as AccountSettings), preferences },
                }),
            },
          ),
        )
        if (successMessage) toast.success(successMessage)
        return true
      } catch (error) {
        notifyError(error, 'Could not save preferences.')
        return false
      }
    },
  }
}

export type AccountPreferences = ReturnType<typeof useLiveAccountPreferences>

export const AccountPreferencesContext =
  createContext<AccountPreferences | null>(null)

/** The signed-in user's editing preferences, on any page, a repository's included. */
export function useAccountPreferences(): AccountPreferences {
  const preferences = useContext(AccountPreferencesContext)
  if (!preferences)
    throw new Error(
      'useAccountPreferences needs <AccountProviders> above it',
    )
  return preferences
}
