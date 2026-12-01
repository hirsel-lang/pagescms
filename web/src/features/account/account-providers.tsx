import type { ReactNode } from 'react'
import {
  AuthenticationContext,
  useLiveAuthentication,
} from './directory-session'
import {
  AccountPreferencesContext,
  useLiveAccountPreferences,
} from './use-account-preferences'

/**
 * Reads the signed-in user's session and editing preferences under the Directory, for every
 * page below it: both are Directory views, and a repository page's nearest Place is its Repo.
 */
export function AccountProviders({ children }: { children?: ReactNode }) {
  return (
    <AuthenticationContext value={useLiveAuthentication()}>
      <AccountPreferencesContext value={useLiveAccountPreferences()}>
        {children}
      </AccountPreferencesContext>
    </AuthenticationContext>
  )
}
