// A Node client of a dev Place, through the SDK `hirsel dev` generated into `e2e/dev/sdk/`.
// The harness calls as the Directory (subject `directory`), which the dev Places admit for
// their Directory-only entries.
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

import type { Audience, Issuer } from './tokens.ts'

type Outcome = { tag: string; value?: unknown }
type Entry = (args: unknown) => Promise<Outcome>
interface Namespace {
  [name: string]: Entry | Namespace
}

/** An iface `Refusal`, as the SDK decodes it. */
export type Refusal = { tag: string; value?: unknown; values?: unknown[] }

/** A call the Place answered with `Error(refusal)`. */
export class Refused extends Error {
  constructor(
    entry: string,
    readonly refusal: Refusal,
  ) {
    super(`${entry} refused: ${describe(refusal)}`)
  }
}

export interface PlaceClient {
  /** Calls `path` (below the program's module) and answers its `Ok` value or throws. */
  call<T>(path: string, args: unknown): Promise<T>
  close(): Promise<void>
}

function lookup(tree: Namespace, path: string): Entry {
  let node: Entry | Namespace | undefined = tree
  for (const part of path.split('.')) {
    if (typeof node !== 'object') break
    node = node[part]
  }
  if (typeof node !== 'function') throw new Error(`No entry ${path}`)
  return node
}

export async function openPlace(options: {
  sdk: string
  program: 'repo' | 'directory'
  address: string
  audience: Audience
  issuer: Issuer
}): Promise<PlaceClient> {
  const load = (path: string) => import(pathToFileURL(join(options.sdk, path)).href)
  const [live, memory, entries] = await Promise.all([
    load('client/live.js'),
    load('client/memory.js'),
    load(`${options.program}/entries.js`),
  ])
  const client = await live.Client.open({
    url: `ws://${options.address}/hirsel`,
    identity: entries.identity,
    kinds: entries.kind,
    wants: entries.want,
    storage: new memory.MemoryStorage(),
    crashDurable: false,
    credential: async () =>
      new TextEncoder().encode(options.issuer.mint(options.audience, 'directory')),
  })
  await client.whenReady()
  const calls = entries.bind(client).call[options.program] as Namespace
  return {
    async call<T>(path: string, args: unknown): Promise<T> {
      const outcome = await lookup(calls, path)(args)
      if (outcome.tag !== 'Returned')
        throw new Error(`${options.program}.${path}: ${outcome.tag} ${describe(outcome)}`)
      const result = outcome.value as { tag: 'Ok' | 'Error'; value: unknown }
      if (result.tag !== 'Ok') throw new Refused(`${options.program}.${path}`, result.value as Refusal)
      return result.value as T
    },
    close: () => client.close(),
  }
}

function describe(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    typeof v === 'bigint' ? v.toString() : v instanceof Uint8Array ? `<${v.length} bytes>` : v,
  )
}
