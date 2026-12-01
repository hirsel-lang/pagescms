// The tab's session (docs/DESIGN.md §3.3, §5.2 `__root`): `GET /api/session` once to decide
// signed in or not, then the Directory's `me` view carries it live. `refreshSession` re-reads
// it after a sign-in, sign-out or profile change that the SPA made itself.
import type { AuthenticationState } from '#/lib/authentication'

let current: Promise<AuthenticationState> | undefined

async function fetchSession(): Promise<AuthenticationState> {
  const response = await fetch('/api/session', {
    cache: 'no-store',
    credentials: 'same-origin',
  })
  if (!response.ok)
    throw new Error(`Session request failed (${response.status})`)
  return (await response.json()) as AuthenticationState
}

/** The session as of the last read; one request per tab until `refreshSession`. */
export function readSession(): Promise<AuthenticationState> {
  current ??= fetchSession()
  current.catch(() => {
    current = undefined
  })
  return current
}

export function refreshSession(): Promise<AuthenticationState> {
  current = undefined
  return readSession()
}
