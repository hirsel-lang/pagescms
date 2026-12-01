// The signed-in session as the Directory pages read it (docs/DESIGN.md §3.2 `GET /api/session`,
// §5.3 `__root`). The route guards read `GET /api/session` once per tab (`readSession`); a page
// then follows the Directory's live `me` view, so a profile change, a language change or a
// revoked session shows without a poll. Both carry the same `AuthState`: the route body is the
// upstream JSON spelling, the view the Hirsel one.
import type { Settled } from '@hirsel/react'
import { createContext, use, useContext, useEffect } from 'react'
import { refusalMessage, useDirectoryView } from '#/place'
import type { AuthState, Frozen, Refusal } from '#/place'
import { readSession, refreshSession } from '#/place/session'
import { isLocale } from '#/i18n/locale'
import { getSignInUrl } from '#/lib/auth-redirect'
import type { AuthenticationState } from '#/lib/authentication'

export function authenticationFrom(
  state: Frozen<AuthState>,
): AuthenticationState {
  const user = state.user.tag === 'Some' ? state.user.value : undefined
  const receipt =
    state.local_data_receipt.tag === 'Some'
      ? state.local_data_receipt.value
      : undefined
  return {
    locale: isLocale(state.locale) ? state.locale : undefined,
    ...(receipt ? { localDataReceipt: receipt } : {}),
    user: user
      ? {
          id: user.id.ulid,
          name: user.name,
          email: user.email.lower,
          image: user.image || null,
          githubUsername:
            user.github_username.tag === 'Some'
              ? user.github_username.value
              : null,
        }
      : null,
    profileCompleted: state.profile_completed,
    isAdmin: state.is_admin,
    methods: { ...state.methods },
  }
}

/**
 * The live session, read once under the Directory by `AccountProviders`. Until the `me` view's
 * first image it is the session the route guard read. When the Directory ends the session
 * (signed out elsewhere, revoked by an admin) the tab goes to sign-in.
 */
export function useLiveAuthentication(): AuthenticationState {
  const me = useDirectoryView('me', undefined)
  const initial = use(readSession())
  const live = me.status === 'ready' ? authenticationFrom(me.value) : undefined
  const ended =
    (me.status === 'refused' && me.refusal.tag === 'Unauthenticated') ||
    (live !== undefined && live.user === null)
  useEffect(() => {
    if (!ended) return
    void refreshSession().finally(() =>
      window.location.replace(getSignInUrl(window.location.href)),
    )
  }, [ended])
  return live ?? initial
}

export const AuthenticationContext = createContext<AuthenticationState | null>(
  null,
)

/**
 * The signed-in session of any page, repository pages included: `me` is a Directory view, and a
 * repository page's nearest Place is its Repo, so the root reads it once for every page below.
 */
export function useAuthentication(): AuthenticationState {
  const auth = useContext(AuthenticationContext)
  if (!auth)
    throw new Error('useAuthentication needs <AccountProviders> above it')
  return auth
}

/** A refused or unsettled Directory call, with the sentence the SPA shows for it. */
export class DirectoryCallError extends Error {
  constructor(
    message: string,
    readonly refusal?: Frozen<Refusal> | Refusal,
    readonly failure?: string,
  ) {
    super(message)
    this.name = 'DirectoryCallError'
  }
}

/** The reply of a settled call, or a `DirectoryCallError` carrying the refusal's sentence. */
export function settled<T>(result: Settled<T, Frozen<Refusal> | Refusal>): T {
  if (result.ok) return result.value
  if (result.refusal !== undefined)
    throw new DirectoryCallError(
      refusalMessage(result.refusal as Frozen<Refusal>),
      result.refusal,
    )
  // No result (the Place refused or lost the call): the caller's own fallback sentence shows.
  throw new DirectoryCallError('Unknown error', undefined, result.failure)
}
