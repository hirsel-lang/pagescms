// Loads the generated SDK (docs/DESIGN.md §5.2): `hirsel sdk ts` writes `sdk/client/` once and
// `sdk/directory/`, `sdk/repo/` per Place program (§7.3 S4). The output is not committed, so
// it is reached through `import.meta.glob`: the build compiles without it, and opening a Place
// before it was generated fails with a message that says so.
//
// The interfaces below are the part of the pin's generated client this adapter touches,
// written by hand because there is no Place program to generate from before M1. `@hirsel/react`
// b8767f6 targets a later SDK generation (§7.3 P2): at the pin `Client.open` takes no `onState`
// (state comes from `observeState`) and a subscription takes no change callback (changes come
// from `signals(client).track`), so `open` and `track` here are that glue.
import type {
  CallOptions,
  DecodedSubscription,
  Outcome,
  PendingCall,
  Projection,
} from './wire'

export type ClientState =
  | 'Connecting'
  | 'Ready'
  | 'Backoff'
  | 'ConnectDenied'
  | 'Incompatible'
  | 'Unbound'
  | 'CredentialNeeded'
  | 'Fenced'
  | 'StorageUnavailable'
  | 'SubjectTooLong'
  | 'Closed'

/** A call this tab sent that the Place has not answered yet (CLIENT-SPEC §6). */
export interface PendingIntent {
  readonly entry: unknown
  readonly arguments: Uint8Array
}

export interface GeneratedClient {
  readonly state: ClientState | object
  observeState(listener: (state: ClientState) => void): () => void
  /** The session's unanswered calls, in every connection state. */
  pending(access: 'arguments'): PendingIntent[]
  /** The stub path (`repo.entry.create`) and decoded arguments of a pending call. */
  decodeIntent(
    intent: PendingIntent,
  ): { path: string; args: unknown } | undefined
  /** Every published batch; a settled call arrives as one of its `fates`. */
  observe(listener: () => void): () => void
  whenReady(): Promise<void>
  close(): Promise<void>
}

/** What `bind(client)` returns, read by dotted path (`call['account']['update']`). */
export interface BoundApi {
  call: Namespace<
    (args: unknown, options?: CallOptions) => PendingCall<Outcome<unknown>>
  >
  subscribeDecoded: Namespace<(args: unknown) => DecodedSubscription<unknown>>
}
interface Namespace<F> {
  [name: string]: F | Namespace<F>
}

export interface Signals {
  track<S extends DecodedSubscription<unknown>>(sub: S, receive: () => void): S
  preview<T>(
    call: PendingCall<T>,
    project: (projection: Projection) => void,
  ): PendingCall<T>
}

interface ClientModule {
  Client: {
    open(options: {
      url: string
      identity: unknown
      kinds: unknown
      wants: unknown
      storage: unknown
      crashDurable: boolean
      credential: () => Promise<Uint8Array | undefined>
      stubs: unknown
      onDiagnostic?: (message: string) => void
    }): Promise<GeneratedClient>
  }
}
interface MemoryModule {
  MemoryStorage: new () => unknown
}
interface SignalsModule {
  signals(client: GeneratedClient): Signals
}
interface EntriesModule {
  identity: unknown
  want: unknown
  kind: unknown
  stub: unknown
  bind(client: GeneratedClient): BoundApi
}

export type Program = 'directory' | 'repo'

const generated = import.meta.glob([
  './sdk/client/live.js',
  './sdk/client/memory.js',
  './sdk/client/signals.js',
  './sdk/directory/entries.js',
  './sdk/repo/entries.js',
])

async function load<M>(path: string): Promise<M> {
  const loader = generated[path]
  if (!loader)
    throw new Error(
      `The Place SDK is not generated (${path}). Run \`pnpm sdk\` in web/ after \`hirsel dev\` or \`hirsel sdk ts\`.`,
    )
  return (await loader()) as M
}

export interface Sdk {
  open(
    url: string,
    credential: () => Promise<Uint8Array | undefined>,
    hooks: {
      onState(state: ClientState): void
      onDiagnostic(message: string): void
    },
  ): Promise<GeneratedClient>
  bind(client: GeneratedClient): PlaceApi
}

/** The bound entries plus the client's one `signals` session (changes and optimistic previews). */
export interface PlaceApi extends BoundApi {
  signals: Signals
}

export async function loadSdk(program: Program): Promise<Sdk> {
  const [live, memory, signals, entries] = await Promise.all([
    load<ClientModule>('./sdk/client/live.js'),
    load<MemoryModule>('./sdk/client/memory.js'),
    load<SignalsModule>('./sdk/client/signals.js'),
    load<EntriesModule>(`./sdk/${program}/entries.js`),
  ])
  return {
    async open(url, credential, hooks) {
      const client = await live.Client.open({
        url,
        identity: entries.identity,
        kinds: entries.kind,
        wants: entries.want,
        // Each tab keeps its own call log; the Places hold every durable fact (§5.5).
        storage: new memory.MemoryStorage(),
        crashDurable: false,
        credential,
        // Lets `decodeIntent` name a pending call and read its arguments.
        stubs: entries.stub,
        onDiagnostic: hooks.onDiagnostic,
      })
      client.observeState(hooks.onState)
      if (typeof client.state === 'string') hooks.onState(client.state)
      return client
    },
    // A stub path starts at its module path, and each Place keeps its entries under the
    // module named for the program (`repo.entry.save`, `directory.repos.open`), so the
    // adapter roots both trees there and callers name entries as `entry.save`.
    bind: (client) => {
      const bound = entries.bind(client)
      return {
        call: bound.call[program] as BoundApi['call'],
        subscribeDecoded: bound.subscribeDecoded[program] as BoundApi['subscribeDecoded'],
        signals: signals.signals(client),
      }
    },
  }
}

export function lookup<F>(namespace: Namespace<F>, path: string): F {
  let node: F | Namespace<F> | undefined = namespace
  for (const part of path.split('.')) {
    if (typeof node !== 'object') break
    node = (node as Namespace<F>)[part]
  }
  if (typeof node !== 'function')
    throw new Error(`The Place SDK has no entry ${path}`)
  return node
}
