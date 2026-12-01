// The editor side of a draft (docs/DESIGN.md §5.5). The page reads the `entry`, `file` or
// `configuration` view, which carries the mirror's text and the caller's draft, and hands both
// here; edits go back as `draft.put` calls. Two tabs or devices on one entry share the stored
// draft: a revision written elsewhere arrives through the view and replaces untyped text.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useLingui as useUiMessages } from '@lingui/react/macro'
import { useBlocker } from '@tanstack/react-router'
import {
  argumentKey,
  maybe,
  useRepoCall,
  useRepoPlace,
  type DraftKey,
  type EntryId,
  type Option,
  type PagesPlace,
  type DraftView,
  type Frozen,
} from '#/place'
import { notifyError, toast } from '#/lib/notifications'
import {
  DraftSession,
  type DraftCodec,
  type DraftState,
  type DraftTransport,
} from './draft-session'
import { newDraftId } from './draft-text'

const sessions = new WeakMap<PagesPlace, Map<string, DraftSession<unknown>>>()
const noopSubscribe = () => () => {}

/**
 * The id of an entry that has no path yet: the `?draft=` search value, minted once per create
 * page so a reload or another device opening the same address finds the same draft.
 */
export function useCreationId(enabled: boolean): string | undefined {
  const [id, setId] = useState<string>()
  useEffect(() => {
    if (!enabled) return
    const search = new URLSearchParams(window.location.search)
    const current = search.get('draft') ?? newDraftId()
    search.set('draft', current)
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}?${search}`,
    )
    setId(current)
  }, [enabled])
  return id
}

function useDraftTransport(key: DraftKey | undefined): DraftTransport {
  const put = useRepoCall('draft.put')
  const discard = useRepoCall('draft.discard')
  const save = useRepoCall('entry.save')
  const resolve = useRepoCall('entry.resolve')
  const config = useRepoCall('config.save')
  const latest = useRef({ key, put, discard, save, resolve, config })
  latest.current = { key, put, discard, save, resolve, config }
  return useMemo<DraftTransport>(() => {
    const bound = () => {
      const current = latest.current
      if (!current.key) throw new Error('The draft is not ready.')
      return { ...current, key: current.key }
    }
    return {
      put: (expected_rev, patch) => {
        const { put: call, key: k } = bound()
        return call.run({ key: k, expected_rev, patch })
      },
      discard: () => {
        const { discard: call, key: k } = bound()
        return call.run({ key: k })
      },
      save: (rev, message) => {
        const { save: entry, config: configuration, key: k } = bound()
        return k.entry_id.tag === 'Config'
          ? configuration.run({ branch: k.branch, rev })
          : entry.run({ key: k, rev, message: maybe(message) })
      },
      resolve: (rev, message) => {
        const { resolve: call, key: k } = bound()
        return call.run({ key: k, rev, merged: { tag: 'None' }, message: maybe(message) })
      },
    }
  }, [])
}

export function useContentDraft<T>({
  branch,
  entryId,
  view,
  initialValue,
  initialSha,
  codec,
  title,
}: {
  branch: string
  /** `undefined` until the page knows it (a new entry's id comes from the address). */
  entryId: EntryId | undefined
  /** The view's `draft`; `undefined` while the view is pending. */
  view: Frozen<Option<DraftView>> | undefined
  /** The mirror's value and blob. */
  initialValue: T
  initialSha: string | null
  /** Its identity names the format: a new codec (configuration changed) is a new session. */
  codec: DraftCodec<T> & { schema: string }
  title: string | ((value: T) => string)
}) {
  const { t: _t } = useUiMessages()
  const place = useRepoPlace()
  const key = useMemo<DraftKey | undefined>(
    () => (entryId ? { branch, entry_id: entryId } : undefined),
    [branch, entryId && argumentKey(entryId)],
  )
  const transport = useDraftTransport(key)
  const session = useMemo(() => {
    if (!key) return
    let entries = sessions.get(place)
    if (!entries) {
      entries = new Map()
      sessions.set(place, entries)
    }
    const registryKey = argumentKey([key, codec.schema])
    const existing = entries.get(registryKey)
    if (existing) return existing as DraftSession<T>
    const created = new DraftSession<T>(
      registryKey,
      codec,
      transport,
      initialValue,
      initialSha,
    )
    entries.set(registryKey, created as DraftSession<unknown>)
    return created
  }, [place, key, codec.schema])
  useEffect(() => {
    if (session) session.transport = transport
  }, [session, transport])
  useEffect(() => {
    if (session && view)
      session.receive(view.tag === 'Some' ? view.value : undefined, {
        value: initialValue,
        sha: initialSha,
      })
  }, [session, view, initialValue, initialSha])
  const fallback = useMemo<DraftState<T>>(
    () => ({
      value: initialValue,
      baseline: initialValue,
      baseSha: initialSha,
      base: { value: initialValue },
      latest: undefined,
      phase: 'editing',
      rev: 0n,
      ready: false,
      dirty: false,
      pending: 0,
      error: null,
      attentionRevision: 0,
      status: 'Loading draft…',
      savedAt: null,
      outcome: undefined,
    }),
    [initialValue, initialSha],
  )
  const state = useSyncExternalStore(
    session?.subscribe ?? noopSubscribe,
    session?.getSnapshot ?? (() => fallback),
    () => fallback,
  )
  // A commit of an entry is announced once, when the view reports it (`.pages.yml` has its
  // own notice on the configuration page).
  const announced = useRef<number>(undefined)
  useEffect(() => {
    const outcome = state.outcome
    if (outcome?.kind !== 'committed' || announced.current === outcome.at) return
    announced.current = outcome.at
    if (key?.entry_id.tag !== 'Config') toast.success(_t({ message: 'File saved' }))
  }, [state.outcome])
  const visit = useRepoCall('visit')
  const visited = useRef<string>(undefined)
  useEffect(() => {
    if (!key || !state.ready || key.entry_id.tag === 'New') return
    if (key.entry_id.tag === 'Config') return
    const id = argumentKey(key)
    if (visited.current === id) return
    visited.current = id
    void visit.run({
      branch: key.branch,
      entry_id: key.entry_id,
      title: typeof title === 'function' ? title(state.baseline) : title,
    })
  }, [key, state.ready])
  // Leaving the page stores what was typed; a failure keeps the user here with the error shown.
  useBlocker({
    disabled: !session || !state.pending,
    enableBeforeUnload: false,
    shouldBlockFn: async () => {
      if (!session) return false
      try {
        await session.flush()
        return false
      } catch {
        session.requestAttention()
        return true
      }
    },
  })
  useEffect(() => {
    if (!session) return
    const store = () => void session.flush().catch(() => {})
    window.addEventListener('pagehide', store)
    return () => {
      window.removeEventListener('pagehide', store)
      store()
    }
  }, [session])
  return {
    ...state,
    session,
    setValue: session?.setValue ?? (() => {}),
    flush: () => session?.flush() ?? Promise.resolve(),
    save: (message?: string, value?: T) =>
      session
        ? session.save(message, value)
        : Promise.reject(new Error('The draft is not ready.')),
    discard: () => session?.discard() ?? Promise.resolve(),
    download: session?.download ?? (() => {}),
    reportSaveError: (error: unknown) => {
      if (!session || state.error !== error) return false
      const message = _t({
        message: 'Could not save changes. Check the draft for details.',
      })
      notifyError(error, message, { title: message })
      return true
    },
  }
}
