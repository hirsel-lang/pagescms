import { useRef } from 'react'
import { useDirectoryView } from '#/place'
import type { DirectoryViews, Frozen, Refusal } from '#/place'

/**
 * A paged admin view that keeps showing its last image while a new search or page is
 * asked (`stale`), and keeps it if the Directory refuses the new one (`refusal`).
 */
export function useLastView<
  N extends 'admin_users' | 'admin_repos' | 'admin_allowlist',
>(name: N, args: DirectoryViews[N]['args']) {
  const view = useDirectoryView(name, args)
  const last = useRef<{ value: Frozen<DirectoryViews[N]['value']> }>(undefined)
  if (view.status === 'ready') last.current = { value: view.value }
  return {
    value: last.current?.value,
    stale: view.status === 'pending' && last.current !== undefined,
    refusal:
      view.status === 'refused' ? (view.refusal as Frozen<Refusal>) : undefined,
  }
}
