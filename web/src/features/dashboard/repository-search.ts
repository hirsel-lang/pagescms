import { useEffect, useRef, useState } from 'react'
import { useDirectoryCall } from '#/place'
import { settled } from '#/features/account/directory-session'
import {
  accountKey,
  repoAccountOf,
  repositorySummaryFrom,
} from './repository-account'
import type { RepositoryAccount, RepositorySummary } from './repository-account'

/**
 * `repos.search` for one account and keyword. A call, not a view: GitHub is asked again when
 * the account or keyword changes or on retry. While a new keyword is asked, the account's
 * last list stays (`isPlaceholderData`).
 */
export function useRepositorySearch(
  account: RepositoryAccount | null,
  keyword: string,
) {
  const search = useDirectoryCall('repos.search')
  const run = useRef(search.run)
  run.current = search.run
  const owner = account ? accountKey(account) : ''
  const key = `${owner}\n${keyword.toLowerCase()}`
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{
    key: string
    owner: string
    data?: RepositorySummary[]
    error?: unknown
    fetching: boolean
  }>({ key: '', owner: '', fetching: false })
  useEffect(() => {
    if (!account) return
    let live = true
    setState((previous) => ({ ...previous, fetching: true }))
    void run
      .current({ account: repoAccountOf(account), query: keyword })
      .then((result) => {
        if (!live) return
        try {
          const data = settled(result).map(repositorySummaryFrom)
          setState({ key, owner, data, fetching: false })
        } catch (error) {
          setState((previous) => ({
            key,
            owner,
            data: previous.owner === owner ? previous.data : undefined,
            error,
            fetching: false,
          }))
        }
      })
    return () => {
      live = false
    }
    // `account` is named by `owner`; a new object for the same account asks nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])
  const data = account && state.owner === owner ? state.data : undefined
  const current = state.key === key
  const error = current ? state.error : undefined
  return {
    data,
    error,
    isError: error !== undefined,
    isSuccess: current && error === undefined && data !== undefined,
    isPlaceholderData: data !== undefined && !current,
    isPending: data === undefined && error === undefined,
    isFetching: state.fetching || !current,
    refetch: () => setAttempt((value) => value + 1),
  }
}
