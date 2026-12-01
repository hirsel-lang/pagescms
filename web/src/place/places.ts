// Opening the two Places (docs/DESIGN.md §2.6, §5.2). The Directory is one connection per tab;
// a Repo is one connection per repository, shared by every route on it and closed
// `REPO_LINGER_MS` after the last one leaves.
import { openPlace, type Place } from '@hirsel/react'
import type { RepoOpened } from './directory-api'
import type { Refusal } from './iface'
import {
  loadSdk,
  lookup,
  type GeneratedClient,
  type PlaceApi,
  type Program,
} from './sdk'
import type { Outcome, Result } from './wire'

export type PagesPlace = Place<GeneratedClient, PlaceApi>

export const REPO_LINGER_MS = 30_000

/**
 * The credential source of a Hello: a scoped token for `audience` from the Directory, minted
 * per request (§2.6). `undefined` when the session is gone, which the client reports as
 * `CredentialNeeded`.
 */
export function token(audience: string): () => Promise<Uint8Array | undefined> {
  return async () => {
    const response = await fetch(
      `/api/token?aud=${encodeURIComponent(audience)}`,
      {
        cache: 'no-store',
        credentials: 'same-origin',
      },
    )
    if (response.status === 401) return undefined
    if (!response.ok)
      throw new Error(`Token request failed (${response.status})`)
    return new Uint8Array(await response.arrayBuffer())
  }
}

async function open(
  program: Program,
  url: string,
  audience: string,
): Promise<PagesPlace> {
  const sdk = await loadSdk(program)
  return openPlace<GeneratedClient, PlaceApi>({
    url,
    open: (hooks) => sdk.open(hooks.url, token(audience), hooks),
    bind: sdk.bind,
  })
}

export function openDirectory(): Promise<PagesPlace> {
  return open('directory', '/hirsel', 'directory')
}

let directory: Promise<PagesPlace> | undefined

/** The tab's one Directory connection, opened on first use; a failed open is not kept. */
export function sharedDirectory(): Promise<PagesPlace> {
  const opening = (directory ??= openDirectory())
  opening.catch(() => {
    if (directory === opening) directory = undefined
  })
  return opening
}

/** Closes the tab's Directory (after sign-out); the next `sharedDirectory` opens a new one. */
export async function closeDirectory(): Promise<void> {
  const opening = directory
  directory = undefined
  const place = await opening?.catch(() => undefined)
  await place?.close()
}

/** Why a repository could not be opened: the Directory's refusal, or a call that had no result. */
export class RepoOpenError extends Error {
  constructor(
    readonly refusal: Refusal | undefined,
    message: string,
  ) {
    super(message)
    this.name = 'RepoOpenError'
  }
}

function refusalText(refusal: Refusal): string {
  return 'value' in refusal && typeof refusal.value === 'string'
    ? refusal.value
    : 'values' in refusal
      ? refusal.values[1]
      : refusal.tag
}

/** `directory.repos.open`, then the Repo's wire (§2.6 steps 1–2). */
export async function openRepo(
  directory: PagesPlace,
  owner: string,
  name: string,
): Promise<{ place: PagesPlace; opened: RepoOpened }> {
  const call = lookup(directory.api.call, 'repos.open')
  const outcome = (await call({ owner, name })) as Outcome<
    Result<RepoOpened, Refusal>
  >
  if (outcome.tag !== 'Returned')
    throw new RepoOpenError(undefined, `repos.open: ${outcome.tag}`)
  if (outcome.value.tag === 'Error')
    throw new RepoOpenError(
      outcome.value.value,
      refusalText(outcome.value.value),
    )
  const opened = outcome.value.value
  const key = opened.place_key.text
  const place = await open(
    'repo',
    `/place/${encodeURIComponent(key)}/hirsel`,
    key,
  )
  return { place, opened }
}

interface Shared {
  readonly directory: PagesPlace
  readonly opening: Promise<{ place: PagesPlace; opened: RepoOpened }>
  users: number
  linger?: ReturnType<typeof setTimeout>
}

const repos = new Map<string, Shared>()

/**
 * A shared handle on the Repo of `owner/name`. Call `release` when the route leaves; the
 * connection closes `REPO_LINGER_MS` after the last release. A failed open is not kept.
 */
export function acquireRepo(
  directory: PagesPlace,
  owner: string,
  name: string,
): {
  opening: Promise<{ place: PagesPlace; opened: RepoOpened }>
  release(): void
} {
  const id = `${owner.toLowerCase()}/${name.toLowerCase()}`
  let shared = repos.get(id)
  if (shared && (shared.directory !== directory || shared.directory.closed)) {
    void close(id, shared)
    shared = undefined
  }
  if (!shared) {
    const opening = openRepo(directory, owner, name)
    const created: Shared = { directory, opening, users: 0 }
    opening.catch(() => {
      if (repos.get(id) === created) repos.delete(id)
    })
    repos.set(id, created)
    shared = created
  }
  const held = shared
  clearTimeout(held.linger)
  held.users += 1
  let released = false
  return {
    opening: held.opening,
    release() {
      if (released) return
      released = true
      held.users -= 1
      if (held.users > 0) return
      held.linger = setTimeout(() => {
        if (held.users === 0) void close(id, held)
      }, REPO_LINGER_MS)
    },
  }
}

async function close(id: string, shared: Shared): Promise<void> {
  if (repos.get(id) === shared) repos.delete(id)
  clearTimeout(shared.linger)
  const opened = await shared.opening.catch(() => undefined)
  await opened?.place.close()
}
