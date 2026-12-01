// The Directory side of the dev Repo's queue (docs/DESIGN.md §2.5, §2.7), played against the
// fake GitHub: it claims each work item, does what the Directory would (mirror a branch, list
// branches, type `.pages.yml`, commit an op), and completes it. Test-only and serial: one
// claim at a time, which is all the browser tests need.
import { createHash } from 'node:crypto'

import { initialFiles } from '../fake-github/seed.ts'
import { configOf } from './config.ts'
import type { PlaceClient } from './place.ts'

type Sha = { hex: string }
type Opt<T> = { tag: 'None' } | { tag: 'Some'; value: T }
type Lease = { item: bigint; grant: bigint }
type Item =
  | { tag: 'GitHubOp'; value: { n: bigint } }
  | { tag: 'Sync'; values: [string, unknown] }
  | { tag: 'Branches' }
  | { tag: 'ParseConfig'; values: [string, Sha] }
  | { tag: 'Membership'; value: unknown }
  | { tag: 'Touched'; value: bigint }
type Reply =
  | { tag: 'Done' }
  | { tag: 'Superseded' }
  | { tag: 'Want'; value: number[] }
  | { tag: 'Claimed'; value: { tag: 'Idle' } | { tag: 'Work'; value: { lease: Lease; item: Item } } }
  | { tag: 'Op'; value: OutboxRow }
  | { tag: 'Files'; value: OpFile[] }
  | { tag: 'Part'; value: Uint8Array }
interface OutboxRow {
  kind: { tag: string; value?: unknown }
  branch: string
  files: number
  message: string
}
interface OpFile {
  path: string
  base: Opt<Sha>
  change: { tag: 'Put'; values: [number, bigint] } | { tag: 'Remove' } | { tag: 'MoveFrom'; value: string }
}
interface TreeEntry {
  path: string
  type: 'blob' | 'tree'
  sha: string
  size?: number
}

const REPO = 'pagescms/fixture'
export const REPO_ID = 1n
const PART_MAX = 32768
const NODES_PER_BATCH = 100
const LEASE_MS = 60_000n

export interface Executor {
  /** Ticks the Repo's clock and runs every item that is due; resolves when the queue is idle. */
  drain(): Promise<void>
  push(branch: string, files: Record<string, string | null>, deliver?: boolean): Promise<void>
  read(branch: string, path: string): Promise<string | null>
  /**
   * Commits `data` at `path` on `branch` as the Directory's media upload does (§5.4) and
   * patches the Repo's mirror with the new file, naming `uid` as the uploader; answers the blob.
   */
  upload(branch: string, path: string, data: Buffer, message: string, uid: string): Promise<string>
  /** Pushes back to `main` whatever earlier tests changed since the fixture's first commit, and mirrors it. */
  restore(): Promise<void>
  /**
   * Sets what the next commit of an op does: `hold` parks it (and the queue behind it) until
   * `release` lets it commit or `fail` rejects it; `fail` alone rejects the next one at once.
   */
  gateCommit(mode: 'hold' | 'release' | 'fail'): void
  stop(): Promise<void>
}

export function startExecutor(options: {
  repo: PlaceClient
  github: string
  onError(error: unknown): void
}): Executor {
  const { repo, github } = options
  const call = (args: unknown) => repo.call<Reply>('directory.call', args)
  const api = async (path: string, init?: { method?: string; body?: unknown }) => {
    const response = await fetch(`${github}/repos/${REPO}/${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        authorization: 'Bearer e2e-executor',
        'content-type': 'application/json',
      },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    })
    if (!response.ok && response.status !== 204)
      throw new Error(`fake GitHub ${init?.method ?? 'GET'} ${path}: ${response.status}`)
    return response.status === 204 ? undefined : ((await response.json()) as Record<string, unknown>)
  }
  const tree = async (ref: string) =>
    ((await api(`git/trees/${encodeURIComponent(ref)}?recursive=1`))!.tree as TreeEntry[])
  const blob = async (sha: string) =>
    Buffer.from(String((await api(`git/blobs/${sha}`))!.content), 'base64')
  const head = async (branch: string) =>
    String(((await api(`git/ref/heads/${encodeURIComponent(branch)}`))!.object as Record<string, unknown>).sha)

  async function sync(branch: string) {
    const target = { hex: await head(branch) }
    const entries = await tree(branch)
    let seq = 0
    const wanted: TreeEntry[] = []
    for (let at = 0; at < entries.length; at += NODES_PER_BATCH) {
      const batch = entries.slice(at, at + NODES_PER_BATCH)
      const reply = await call({
        tag: 'MirrorApply',
        value: {
          branch,
          target,
          seq: seq++,
          mode: { tag: 'Stage' },
          by: { tag: 'None' },
          items: batch.map((entry) => ({
            tag: 'Node',
            value: {
              path: entry.path,
              sha: { hex: entry.sha },
              size: BigInt(entry.size ?? 0),
              kind: { tag: entry.type === 'tree' ? 'Dir' : 'File' },
            },
          })),
        },
      })
      if (reply.tag === 'Want') for (const position of reply.value) wanted.push(batch[position])
    }
    for (const entry of wanted) {
      const data = await blob(entry.sha)
      const of = Math.max(1, Math.ceil(data.length / PART_MAX))
      for (let n = 0; n < of; n++)
        await call({
          tag: 'MirrorApply',
          value: {
            branch,
            target,
            seq: seq++,
            mode: { tag: 'Stage' },
            by: { tag: 'None' },
            items: [
              {
                tag: 'Text',
                value: {
                  path: entry.path,
                  sha: { hex: entry.sha },
                  n,
                  of,
                  data: new Uint8Array(data.subarray(n * PART_MAX, (n + 1) * PART_MAX)),
                },
              },
            ],
          },
        })
    }
    await call({ tag: 'MirrorSeal', values: [branch, target] })
  }

  async function branches() {
    const listed = (await api('branches')) as unknown as { name: string; commit: { sha: string } }[]
    await call({
      tag: 'BranchesPut',
      values: [
        listed.map((branch) => ({
          branch: branch.name,
          head: { hex: branch.commit.sha },
          protected: { tag: 'Some', value: false },
        })),
        BigInt(Date.now()),
      ],
    })
  }

  async function parseConfig(branch: string, sha: Sha) {
    const { config, errors } = configOf((await blob(sha.hex)).toString('utf8'))
    await call({ tag: 'ConfigPut', value: { branch, sha, config, errors } })
    // The mirror wants a file's text by the area the config puts it in, so a sync that ran
    // before this config skipped the content; mirror the branch again under it.
    await sync(branch)
  }

  /** Commits the op's files on its branch, or dispatches its workflow; answers how it ended. */
  // The next commit's gate: open once released or failed.
  let gate: { opened: Promise<void>; open(): void; fail: boolean } | undefined
  function gateCommit(mode: 'hold' | 'release' | 'fail') {
    if (!gate) {
      let open = () => {}
      const opened = new Promise<void>((resolve) => (open = resolve))
      gate = { opened, open, fail: false }
    }
    if (mode === 'hold') return
    gate.fail = mode === 'fail'
    gate.open()
  }
  async function passGate() {
    const passing = gate
    if (!passing) return true
    await passing.opened
    gate = undefined
    return !passing.fail
  }

  async function githubOp(op: { n: bigint }): Promise<unknown> {
    const row = (await call({ tag: 'OutboxOp', value: op })) as Extract<Reply, { tag: 'Op' }>
    const { kind, branch } = row.value
    if (kind.tag === 'ActionRun') {
      const run = kind.value as {
        workflow: string
        ref_name: string
        inputs: { name: string; value: { tag: 'Str' | 'Num' | 'Flag'; value: unknown } }[]
      }
      const inputs = Object.fromEntries(run.inputs.map((input) => [input.name, input.value.value]))
      await api(`actions/workflows/${encodeURIComponent(run.workflow)}/dispatches`, {
        method: 'POST',
        body: { ref: run.ref_name || branch, inputs },
      })
      return { tag: 'Dispatched', value: { tag: 'None' } }
    }
    if (kind.tag === 'ActionCancel') return { tag: 'Cancelled' }
    if (!(await passGate())) return { tag: 'Rejected', value: 'The commit failed' }
    const files: OpFile[] = []
    while (files.length < row.value.files) {
      const page = (await call({ tag: 'OutboxFiles', values: [op, files.length] })) as Extract<
        Reply,
        { tag: 'Files' }
      >
      if (!page.value.length) break
      files.push(...page.value)
    }
    const live = new Map((await tree(branch)).filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]))
    for (const file of files) {
      const base = file.base.tag === 'Some' ? file.base.value.hex : undefined
      const now = live.get(file.path)
      if (file.change.tag !== 'MoveFrom' && base !== now && !(base === undefined && now === undefined))
        return { tag: 'Conflict', values: [file.path, { hex: now ?? '' }] }
    }
    const entries: { path: string; sha: string | null }[] = []
    const written: { path: string; sha: Sha }[] = []
    for (const [index, file] of files.entries()) {
      if (file.change.tag === 'Remove') {
        entries.push({ path: file.path, sha: null })
        continue
      }
      if (file.change.tag === 'MoveFrom') {
        const from = file.change.value
        const sha = live.get(from)
        if (!sha) return { tag: 'Conflict', values: [from, { hex: '' }] }
        entries.push({ path: from, sha: null }, { path: file.path, sha })
        written.push({ path: file.path, sha: { hex: sha } })
        continue
      }
      const [parts] = file.change.values
      const chunks: Uint8Array[] = []
      for (let n = 0; n < parts; n++) {
        const part = (await call({ tag: 'OutboxPart', values: [op, index, n] })) as Extract<
          Reply,
          { tag: 'Part' }
        >
        chunks.push(part.value)
      }
      const created = await api('git/blobs', {
        method: 'POST',
        body: { content: Buffer.concat(chunks).toString('base64'), encoding: 'base64' },
      })
      const sha = String(created!.sha)
      entries.push({ path: file.path, sha })
      written.push({ path: file.path, sha: { hex: sha } })
    }
    const sha = await commit(branch, entries, row.value.message)
    return { tag: 'Committed', value: { commit_sha: { hex: sha }, files: written } }
  }

  /** Writes `entries` (a `null` sha removes the path) as one commit on `branch`; answers its sha. */
  async function commit(branch: string, entries: { path: string; sha: string | null }[], message: string) {
    const madeTree = await api('git/trees', { method: 'POST', body: { base_tree: branch, tree: entries } })
    const made = await api('git/commits', {
      method: 'POST',
      body: { message, tree: madeTree!.sha, parents: [await head(branch)] },
    })
    await api(`git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: { sha: made!.sha },
    })
    return String(made!.sha)
  }

  /**
   * Pushes `files` (text, or `null` to remove) to `branch` the way someone outside the CMS
   * would, delivers the push webhook to the Repo (unless `deliver` is false: a push the Repo
   * misses until it next syncs) and runs what it queues.
   */
  async function push(branch: string, files: Record<string, string | null>, deliver = true) {
    const before = await head(branch)
    const live = new Set((await tree(branch)).map((entry) => entry.path))
    const entries: { path: string; sha: string | null }[] = []
    const added: string[] = []
    const modified: string[] = []
    const removed: string[] = []
    for (const [path, text] of Object.entries(files)) {
      if (text === null) {
        entries.push({ path, sha: null })
        removed.push(path)
        continue
      }
      const created = await api('git/blobs', {
        method: 'POST',
        body: { content: Buffer.from(text).toString('base64'), encoding: 'base64' },
      })
      entries.push({ path, sha: String(created!.sha) })
      ;(live.has(path) ? modified : added).push(path)
    }
    const after = await commit(branch, entries, 'e2e push')
    if (!deliver) return
    await call({
      tag: 'Ingest',
      values: [
        `e2e-${Date.now()}-${Math.random()}`,
        {
          tag: 'Push',
          value: {
            repo: { id: { id: REPO_ID }, owner_id: 1n, owner: 'pagescms', name: 'fixture' },
            branch,
            before: { tag: 'Some', value: { hex: before } },
            after: { tag: 'Some', value: { hex: after } },
            // The head commit is made just above, so its date is now.
            head_ms: { tag: 'Some', value: BigInt(Date.now()) },
            added,
            modified,
            removed,
            truncated: false,
          },
        },
      ],
    })
    // A drain already running may have claimed before the push queued its work.
    await drain()
    await drain()
  }

  async function upload(branch: string, path: string, data: Buffer, message: string, uid: string) {
    const created = await api('git/blobs', {
      method: 'POST',
      body: { content: data.toString('base64'), encoding: 'base64' },
    })
    const sha = String(created!.sha)
    const target = { hex: await commit(branch, [{ path, sha }], message) }
    await call({
      tag: 'MirrorApply',
      value: {
        branch,
        target,
        seq: 0,
        mode: { tag: 'Patch' },
        by: { tag: 'Some', value: { ulid: uid } },
        items: [
          {
            tag: 'Node',
            value: { path, sha: { hex: sha }, size: BigInt(data.length), kind: { tag: 'File' } },
          },
        ],
      },
    })
    return sha
  }

  /** The text of `path` on `branch` now, or `null` when it does not exist. */
  async function read(branch: string, path: string) {
    const entry = (await tree(branch)).find((item) => item.path === path && item.type === 'blob')
    return entry ? (await blob(entry.sha)).toString('utf8') : null
  }

  async function restore() {
    // A gate an earlier test left lets its commit through and is gone.
    gate?.open()
    gate = undefined
    const blobSha = (text: string) => {
      const content = Buffer.from(text)
      return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex')
    }
    // A commit the last test queued (a move it saw granted) must land before the tree is read,
    // or it lands after the restore and undoes it. A drain already running may have looked for
    // work before that commit was queued, so the second one is the one sure to run it.
    await drain()
    await drain()
    const files: Record<string, string | null> = {}
    const live = new Map(
      (await tree('main')).filter((entry) => entry.type === 'blob').map((entry) => [entry.path, entry.sha]),
    )
    for (const [path, text] of initialFiles) if (live.get(path) !== blobSha(text)) files[path] = text
    for (const path of live.keys()) if (!initialFiles.has(path)) files[path] = null
    if (!Object.keys(files).length) return
    await push('main', files)
    // The push queues a sync of the mirror; the next test reads the mirror, so it waits for
    // that work. A drain already running may have looked for work before the push, so the
    // second one is the one sure to run it.
    await drain()
    await drain()
  }

  async function run(item: Item): Promise<unknown> {
    switch (item.tag) {
      case 'Sync':
        await sync(item.values[0])
        return { tag: 'Done' }
      case 'Branches':
        await branches()
        return { tag: 'Done' }
      case 'ParseConfig':
        await parseConfig(item.values[0], item.values[1])
        return { tag: 'Done' }
      case 'GitHubOp':
        return { tag: 'Op', value: await githubOp(item.value) }
      default:
        return { tag: 'Done' }
    }
  }

  let stopped = false
  let draining: Promise<void> | undefined
  async function drainOnce() {
    await repo.call('directory.tick', { now_ms: BigInt(Date.now()), repo_id: { id: REPO_ID } })
    for (;;) {
      const claimed = await call({ tag: 'Claim', value: LEASE_MS })
      if (claimed.tag !== 'Claimed' || claimed.value.tag !== 'Work') return
      const { lease, item } = claimed.value.value
      let result: unknown
      try {
        result = await run(item)
      } catch (error) {
        options.onError(error)
        await call({ tag: 'Release', values: [lease, BigInt(Date.now() + 1000)] })
        return
      }
      await call({ tag: 'Complete', values: [lease, result] })
    }
  }
  const drain = () => {
    draining ??= drainOnce().finally(() => {
      draining = undefined
    })
    return draining
  }
  const timer = setInterval(() => {
    if (!stopped) drain().catch(options.onError)
  }, 150)
  return {
    drain,
    push,
    read,
    upload,
    restore,
    gateCommit,
    async stop() {
      stopped = true
      clearInterval(timer)
      await draining?.catch(() => undefined)
    },
  }
}
