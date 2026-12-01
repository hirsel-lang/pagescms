import { useEffect } from 'react'
import { readSession, refreshSession, signOut } from '#/place'
import type { AuthenticationState } from '#/lib/authentication'
import {
  accountWasDeleted,
  clearDeletedAccountData,
  DELETED_ACCOUNTS_KEY,
  deletedAccounts,
  forgetDeletedAccount,
  localAccountReceipts,
  rememberLocalAccount,
} from './local-account-storage'

/** `POST /api/account/deleted-local` (docs/DESIGN.md §3.6): the receipted accounts that are gone. */
async function deletedLocalAccounts(receipts: string[]): Promise<string[]> {
  const response = await fetch('/api/account/deleted-local', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ receipts }),
  })
  if (!response.ok)
    throw new Error(`Local data check failed (${response.status})`)
  return (await response.json()) as string[]
}

export function LocalAccountData() {
  useEffect(() => {
    let running = false
    let rerun = false
    let disposed = false
    const isMounted = () => !disposed
    const cleaned = new Set<string>()
    // The tab's session as last read (`readSession`); a sweep re-reads it on focus.
    let session: AuthenticationState | undefined
    const current = () => session
    function remember() {
      const state = current()
      if (
        state?.user &&
        state.localDataReceipt &&
        !accountWasDeleted(state.user.id)
      )
        rememberLocalAccount(state.user.id, state.localDataReceipt)
    }
    async function sweep() {
      session = await readSession().catch(() => undefined)
      if (!isMounted() || !current()) return
      if (running) {
        rerun = true
        return
      }
      running = true
      try {
        remember()
        const state = current()
        const active = state?.user?.id
        const markers = new Set(deletedAccounts())
        const deleted = new Set<string>()
        let signedOut = false
        if (active && markers.has(active) && state.localDataReceipt) {
          const removed = await deletedLocalAccounts([state.localDataReceipt])
          if (!isMounted() || current()?.user?.id !== active) return
          if (removed.includes(active)) {
            deleted.add(active)
            await signOut()
          } else {
            const confirmed = await refreshSession()
            session = confirmed
            if (!isMounted() || current()?.user?.id !== active) return
            signedOut = !confirmed.user
            forgetDeletedAccount(active)
            cleaned.delete(active)
            remember()
          }
        }
        const receipts = Object.entries(localAccountReceipts())
          .filter(([account]) => account !== active)
          .map(([, receipt]) => receipt)
        for (let offset = 0; offset < receipts.length; offset += 50) {
          for (const account of await deletedLocalAccounts(
            receipts.slice(offset, offset + 50),
          ))
            deleted.add(account)
        }
        for (const account of deleted) {
          if (cleaned.has(account)) continue
          await clearDeletedAccountData(account)
          cleaned.add(account)
        }
        if (
          isMounted() &&
          active &&
          current()?.user?.id === active &&
          (signedOut || deleted.has(active))
        ) {
          window.location.assign('/sign-in')
        }
      } catch {
        // Offline/blocked browser storage is retried on focus, without erasing
        // drafts merely because authentication or connectivity failed.
      } finally {
        running = false
        if (rerun) {
          rerun = false
          void sweep()
        }
      }
    }
    const storage = (event: StorageEvent) => {
      if (event.key === DELETED_ACCOUNTS_KEY) void sweep()
    }
    window.addEventListener('focus', sweep)
    window.addEventListener('storage', storage)
    void sweep()
    return () => {
      disposed = true
      window.removeEventListener('focus', sweep)
      window.removeEventListener('storage', storage)
    }
  }, [])
  return null
}
