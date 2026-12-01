// Typed views and calls over `@hirsel/react` (docs/DESIGN.md §5.3). A view is one live
// subscription per (entry, arguments), shared by every component that reads it; a read-set hit
// on the Place re-runs it, so there is no cache to invalidate. A call is `useAction` with an
// optional optimistic projection, which the Place's reply reconciles.
import { usePlace, useAction, useLive, type Settled } from '@hirsel/react'
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import type { DirectoryCalls, DirectoryViews } from './directory-api'
import type { Refusal } from './iface'
import type { PagesPlace } from './places'
import { useDirectoryPlace, useRepoPlace } from './providers'
import type { RepoCalls, RepoViews } from './repo-api'
import { lookup } from './sdk'
import type {
  DecodedSubscription,
  Frozen,
  Outcome,
  Projection,
  Result,
} from './wire'

type ViewMap = Record<string, { args: unknown; value: unknown }>
type CallMap = Record<string, { args: unknown; reply: unknown }>

export type ViewState<V> =
  | { status: 'pending' }
  | {
      status: 'ready'
      value: Frozen<V>
      subscription: DecodedSubscription<Result<V, Refusal>>
    }
  | { status: 'refused'; refusal: Frozen<Refusal>; retry(): void }
  | { status: 'ended'; retry(): void }

/** A stable text for view arguments: object keys sorted, `bigint` and bytes spelled out. */
export function argumentKey(value: unknown): string {
  return (
    JSON.stringify(value, (_key, item: unknown) => {
      if (typeof item === 'bigint') return `${item}n`
      if (item instanceof Uint8Array)
        return `bytes:${Array.from(item).join(',')}`
      if (item && typeof item === 'object' && !Array.isArray(item))
        return Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      return item
    }) ?? 'undefined'
  )
}

function useView<V>(
  own: PagesPlace,
  name: string,
  args: unknown,
): ViewState<V> {
  if (usePlace() !== own)
    throw new Error(
      `The view ${name} is read under the wrong Place provider (wrap it in <InDirectory> or a <RepoProvider>)`,
    )
  // A retry asks again on a new subscription; the refused or ended one is let go.
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const snapshot = useLive(
    `${name}:${argumentKey(args)}#${attempt}`,
    (changed) => {
      const subscribe = lookup(own.api.subscribeDecoded, name) as (
        a: unknown,
      ) => DecodedSubscription<Result<V, Refusal>>
      return own.api.signals.track(subscribe(args), changed)
    },
  )
  const subscription = snapshot.handle
  if (!subscription) return { status: 'pending' }
  const access = subscription.value()
  if (access.tag !== 'Ready')
    return access.tag === 'Pending'
      ? { status: 'pending' }
      : { status: 'ended', retry }
  const result = access.value as Frozen<Result<V, Refusal>>
  return result.tag === 'Ok'
    ? { status: 'ready', value: result.value as Frozen<V>, subscription }
    : { status: 'refused', refusal: result.value as Frozen<Refusal>, retry }
}

export interface RunOptions {
  /** Applied to the open subscriptions at once and rolled back if the call is refused. */
  optimistic?: (projection: Projection) => void
}

export interface CallState<A, R> {
  run(args: A, options?: RunOptions): Promise<Settled<R, Refusal>>
  readonly busy: boolean
  readonly last: Settled<R, Refusal> | undefined
  clear(): void
}

function useCall<A, R>(own: PagesPlace, name: string): CallState<A, R> {
  const call = useCallback(
    (args: A, options?: RunOptions): Promise<Outcome<Result<R, Refusal>>> => {
      const entry = lookup(own.api.call, name)
      const pending = entry(args)
      return (
        options?.optimistic
          ? own.api.signals.preview(pending, options.optimistic)
          : pending
      ) as Promise<Outcome<Result<R, Refusal>>>
    },
    [own, name],
  )
  const action = useAction(call)
  return useMemo(
    () => ({
      run: (args: A, options?: RunOptions) =>
        action.run(args, options) as Promise<Settled<R, Refusal>>,
      busy: action.busy,
      last: action.last as Settled<R, Refusal> | undefined,
      clear: action.clear,
    }),
    [action],
  )
}

function viewHook<Views extends ViewMap>(usePlaceOf: () => PagesPlace) {
  return function useTypedView<N extends keyof Views & string>(
    name: N,
    args: Views[N]['args'],
  ): ViewState<Views[N]['value']> {
    return useView<Views[N]['value']>(usePlaceOf(), name, args)
  }
}

function callHook<Calls extends CallMap>(usePlaceOf: () => PagesPlace) {
  return function useTypedCall<N extends keyof Calls & string>(
    name: N,
  ): CallState<Calls[N]['args'], Calls[N]['reply']> {
    return useCall<Calls[N]['args'], Calls[N]['reply']>(usePlaceOf(), name)
  }
}

/** A live Directory view. Must render under the Directory provider (or `<InDirectory>`). */
export const useDirectoryView = viewHook<DirectoryViews & ViewMap>(
  useDirectoryPlace,
)
/** A Directory call. Works anywhere under `<DirectoryProvider>`. */
export const useDirectoryCall = callHook<DirectoryCalls & CallMap>(
  useDirectoryPlace,
)
/** A live view of the current repository. Must render directly under its `<RepoProvider>`. */
export const useRepoView = viewHook<RepoViews & ViewMap>(useRepoPlace)
/** A call on the current repository. */
export const useRepoCall = callHook<RepoCalls & CallMap>(useRepoPlace)

/**
 * The arguments of each `name` call to the current repository this tab sent and the Repo has
 * not answered, read from the client's own queue (CLIENT-SPEC §6). Re-read when the Repo
 * publishes, which is when a call settles; a page that mounts after the call reads it at once.
 */
export function usePendingRepoCalls<N extends keyof RepoCalls & string>(
  name: N,
): RepoCalls[N]['args'][] {
  const { client } = useRepoPlace()
  useSyncExternalStore(
    useCallback(
      (changed: () => void) =>
        client.observe(() => {
          published.set(client, (published.get(client) ?? 0) + 1)
          changed()
        }),
      [client],
    ),
    () => published.get(client) ?? 0,
  )
  return client.pending('arguments').flatMap((intent) => {
    const call = client.decodeIntent(intent)
    return call?.path === `repo.${name}`
      ? [call.args as RepoCalls[N]['args']]
      : []
  })
}

/** How many publications each client has made, so a pending read re-runs after each. */
const published = new WeakMap<object, number>()

/** The sentence to show for a refusal: the kernel's own text where it has one. */
export function refusalMessage(refusal: Frozen<Refusal>): string {
  switch (refusal.tag) {
    case 'PermissionDenied':
    case 'NotFound':
    case 'Invalid':
    case 'Conflict':
    case 'Busy':
    case 'Unavailable':
      return refusal.value
    case 'RateLimited':
      return refusal.values[1]
    case 'Unauthenticated':
      return 'Authentication required'
    case 'Stale':
      return 'This changed somewhere else. Reload before continuing.'
    case 'TooLarge':
      return 'The request exceeds the size limit'
    case 'Capacity':
      return 'The service is at capacity. Try again later.'
    case 'Retired':
    case 'Purged':
      return 'This repository is no longer available.'
  }
}

/** Reads one image of a view and closes it: for an action that needs a value it does not show. */
function readView<V>(own: PagesPlace, name: string, args: unknown): Promise<V> {
  return new Promise((resolve, reject) => {
    const subscribe = lookup(own.api.subscribeDecoded, name) as (
      a: unknown,
    ) => DecodedSubscription<Result<V, Refusal>>
    let subscription: DecodedSubscription<Result<V, Refusal>> | undefined
    let settled = false
    const check = () => {
      if (!subscription || settled) return
      const access = subscription.value()
      if (access.tag === 'Pending') return
      settled = true
      subscription.unsubscribe()
      if (access.tag !== 'Ready')
        return reject(new Error(`The view ${name} ended`))
      const result = access.value as Frozen<Result<V, Refusal>>
      if (result.tag === 'Ok') resolve(result.value as V)
      else reject(new Error(refusalMessage(result.value as Frozen<Refusal>)))
    }
    subscription = own.api.signals.track(subscribe(args), check)
    check()
  })
}

/** One image of a view of the current repository, as a promise. */
export function useRepoRead() {
  const own = useRepoPlace()
  return useCallback(
    <N extends keyof RepoViews & string>(
      name: N,
      args: RepoViews[N]['args'],
    ): Promise<Frozen<RepoViews[N]['value']>> =>
      readView<RepoViews[N]['value']>(own, name, args) as Promise<
        Frozen<RepoViews[N]['value']>
      >,
    [own],
  )
}
