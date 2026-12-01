// One editor's draft, held by the Repo Place (docs/DESIGN.md §5.5). The Repo's `drafts` table is
// the store: every write is a revision-checked `draft.put`, a save is `entry.save` of the stored
// revision, and the outcome (commit, conflict, denial) arrives through the live view that carries
// the draft. The session keeps only what the user typed and has not yet stored.
import type { DraftView, Frozen, OpId, Patch, Refusal } from '#/place'
import { refusalMessage } from '#/place'
import type { Settled } from '@hirsel/react'
import { equalMergeValue } from './merge-draft'
import { joinParts, textPatches } from './draft-text'

/** How an editor's value is stored: the file text the SPA would commit (D6). */
export interface DraftCodec<T> {
  encode(value: T): string
  /** Throws when the text no longer fits the current configuration. */
  decode(text: string): T
}

/** The Repo calls a draft makes, already bound to its `DraftKey`. */
export interface DraftTransport {
  put(expected: bigint, patch: Patch): Promise<Settled<bigint, Refusal>>
  discard(): Promise<Settled<undefined, Refusal>>
  save(rev: bigint, message?: string): Promise<Settled<OpId, Refusal>>
  resolve(rev: bigint, message?: string): Promise<Settled<OpId, Refusal>>
}

/** Where the stored draft is: being edited, carried by an outbox op, or in conflict with GitHub. */
export type DraftPhase = 'editing' | 'saving' | 'conflict'

/** How the last save of this draft ended, as the view showed it. */
export type DraftOutcome =
  | { kind: 'committed'; sha: string | null; at: number }
  | { kind: 'returned'; at: number }

export function sameDraftValue(a: unknown, b: unknown) {
  return equalMergeValue(a, b)
}

export interface DraftState<T> {
  value: T
  /** The mirror's value: what the branch holds now. */
  baseline: T
  /** The blob the draft started from (`base_sha`); the mirror's while there is no draft. */
  baseSha: string | null
  /** The text the draft started from (`Base`). */
  base: { value: T }
  /** GitHub's text, in `Conflict` only. */
  latest: { value: T; sha: string } | undefined
  phase: DraftPhase
  /** The draft's revision in the Repo; 0 when there is none. */
  rev: bigint
  ready: boolean
  dirty: boolean
  /** Edits typed and not yet stored, or a call in flight. */
  pending: number
  error: unknown
  attentionRevision: number
  status: string
  /** When the Repo last stored this draft. */
  savedAt: number | null
  outcome: DraftOutcome | undefined
}

export class DraftRefusedError extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusalMessage(refusal))
  }
}

export class DraftFailureError extends Error {}

function check<R>(settled: Settled<R, Refusal>): R {
  if (settled.ok) return settled.value
  if (settled.refusal) throw new DraftRefusedError(settled.refusal)
  throw new DraftFailureError(settled.failure)
}

function stale(error: unknown): bigint | undefined {
  return error instanceof DraftRefusedError && error.refusal.tag === 'Stale'
    ? error.refusal.value
    : undefined
}

/** How long typing waits before one `draft.put` (upstream debounces its local write the same). */
export const DRAFT_PUT_DELAY_MS = 1500
const REAPPLY_ATTEMPTS = 3

export class DraftSession<T> {
  private listeners = new Set<() => void>()
  private chain: Promise<unknown> = Promise.resolve()
  private timer?: ReturnType<typeof setTimeout>
  /** The text the Repo holds as `Local` at `rev`. */
  private stored: string | undefined
  /** The value changed since it was last stored or adopted. */
  private typed = false
  /** A `Local` the current configuration cannot read; kept for download. */
  private unreadable: string | undefined
  /** Writes of a text other than the value's are under way: the value stays as shown. */
  private holds = 0
  private mirrorSha: string | null
  private state: DraftState<T>

  constructor(
    /** A stable text naming the draft: its `DraftKey` and format. */
    readonly id: string,
    readonly codec: DraftCodec<T>,
    public transport: DraftTransport,
    value: T,
    sha: string | null,
  ) {
    this.mirrorSha = sha
    this.state = {
      value,
      baseline: value,
      baseSha: sha,
      base: { value },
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
    }
  }

  getSnapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  private set(next: Partial<DraftState<T>>) {
    this.state = { ...this.state, ...next }
    this.state.dirty = !sameDraftValue(this.state.value, this.state.baseline)
    for (const listener of this.listeners) listener()
  }
  private report(error: unknown) {
    clearTimeout(this.timer)
    this.set({
      error,
      status: 'Could not store the draft — keep this tab open',
    })
  }
  private enqueue<R>(action: () => Promise<R>): Promise<R> {
    const task = this.chain.catch(() => {}).then(action)
    this.chain = task
    this.set({ pending: this.state.pending + 1 })
    return task
      .catch((error: unknown) => {
        this.report(error)
        throw error
      })
      .finally(() => this.set({ pending: this.state.pending - 1 }))
  }

  /**
   * The view's latest word on this entry: the caller's draft (or none) and the mirror's value.
   * A revision this session did not write is another tab's or device's; it replaces the value
   * unless the user has typed since, in which case the next put re-applies the typing over it.
   */
  receive(
    view: Frozen<DraftView> | undefined,
    mirror: { value: T; sha: string | null },
  ) {
    const was = this.state.phase
    this.mirrorSha = mirror.sha
    const next: Partial<DraftState<T>> = {
      baseline: mirror.value,
      ready: true,
    }
    if (!view) {
      if (this.state.rev !== 0n || !this.state.ready) {
        this.stored = undefined
        this.unreadable = undefined
        if (this.state.error && !this.typed) next.error = null
      }
      // With no draft, what was not typed is the branch's text: a file that lands after the
      // page opened (a create answered in the background) shows its committed value.
      if (!this.typed && !this.holds) next.value = mirror.value
      Object.assign(next, {
        rev: 0n,
        phase: 'editing',
        base: { value: mirror.value },
        baseSha: mirror.sha,
        latest: undefined,
        savedAt: null,
        status: this.typed ? this.state.status : '',
      })
      if (was === 'saving')
        next.outcome = { kind: 'committed', sha: mirror.sha, at: Date.now() }
      this.set(next)
      return
    }
    const row = view.row
    const phase: DraftPhase =
      row.state.tag === 'Saving'
        ? 'saving'
        : row.state.tag === 'Conflict'
          ? 'conflict'
          : 'editing'
    const baseSha = row.base_sha.tag === 'Some' ? row.base_sha.value.hex : null
    try {
      // With no base file (a new entry, or one not created yet) the base is the absent file: the
      // mirror while the file is still missing, else empty text, since a file that appeared
      // since is the other side of a review.
      next.base = {
        value:
          row.base_sha.tag === 'Some'
            ? this.codec.decode(joinParts(view.base))
            : mirror.sha === null
              ? mirror.value
              : this.codec.decode(''),
      }
      next.latest =
        row.state.tag === 'Conflict'
          ? {
              value: this.codec.decode(joinParts(view.latest)),
              sha: row.state.value.hex,
            }
          : undefined
      if (row.rev !== this.state.rev) {
        const local = joinParts(view.local)
        this.stored = local
        if (!this.typed && !this.holds) {
          next.value = this.codec.decode(local)
          this.unreadable = undefined
          next.error = null
        }
      }
    } catch (error) {
      this.unreadable = joinParts(view.local)
      next.error = new Error(
        'The content configuration changed. Your draft is retained; download it or restore the previous configuration before reopening it.',
        { cause: error },
      )
      next.status = 'Draft unavailable'
    }
    Object.assign(next, {
      rev: row.rev,
      phase,
      baseSha,
      savedAt: Number(row.updated_ms),
    })
    if (was === 'saving' && phase === 'editing')
      // Committed with edits made during the save (base moved), or returned unsaved.
      next.outcome =
        baseSha !== this.state.baseSha
          ? { kind: 'committed', sha: baseSha, at: Date.now() }
          : { kind: 'returned', at: Date.now() }
    if (next.error === undefined && !this.unreadable && !this.typed)
      next.status = phase === 'saving' ? 'Saving…' : 'Draft saved'
    this.set(next)
  }

  /**
   * Keeps the value as shown while the caller writes another text to the draft (a create stores
   * the file it commits over the form); the returned function ends the hold.
   */
  hold() {
    this.holds++
    let held = true
    return () => {
      if (held) this.holds--
      held = false
    }
  }

  setValue = (value: T | ((current: T) => T)) => {
    if (this.unreadable) return
    const next =
      typeof value === 'function'
        ? (value as (current: T) => T)(this.state.value)
        : value
    this.typed = true
    this.set({ value: next, ...(this.state.error ? {} : { status: '' }) })
    clearTimeout(this.timer)
    if (this.state.error) return
    // Back at the branch's text: remove the stored draft now, so a reload cannot bring it back.
    if (!this.state.dirty && this.state.rev !== 0n) {
      void this.flush().catch(() => {})
      return
    }
    this.later()
  }

  /** Stores the typed value after the next pause in typing. */
  private later() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      void this.flush().catch(() => {})
    }, DRAFT_PUT_DELAY_MS)
  }

  /** Puts `text` at the current revision; a `Stale` writer re-applies on the newer one. */
  private async store(text: string) {
    const patches = textPatches(text)
    for (let attempt = 0; ; attempt++) {
      let rev = this.state.rev
      try {
        for (const patch of patches)
          rev = check(await this.transport.put(this.state.rev, patch))
      } catch (error) {
        const newer = stale(error)
        if (newer === undefined || attempt + 1 >= REAPPLY_ATTEMPTS) throw error
        this.set({ rev: newer })
        continue
      }
      this.stored = text
      this.typed = this.codec.encode(this.state.value) !== text
      // What was typed while `text` was stored (a save stores the value it was asked with).
      if (this.typed) this.later()
      this.set({
        rev,
        status: 'Draft saved',
        error: null,
        savedAt: Date.now(),
      })
      return
    }
  }

  /** Stores the typed value now. A value equal to the branch's removes the draft. */
  async flush() {
    clearTimeout(this.timer)
    if (!this.typed || this.unreadable) return
    await this.enqueue(() =>
      this.typed
        ? this.storeText(this.codec.encode(this.state.value))
        : Promise.resolve(),
    )
  }

  /** Makes `text` the stored draft, or removes the draft when `text` is the branch's. */
  private async storeText(text: string) {
    if (text === this.stored) {
      this.typed = this.codec.encode(this.state.value) !== text
      return
    }
    if (
      this.state.phase === 'editing' &&
      text === this.codec.encode(this.state.baseline)
    ) {
      if (this.state.rev !== 0n) check(await this.transport.discard())
      this.stored = undefined
      this.typed = this.codec.encode(this.state.value) !== text
      this.set({ rev: 0n, status: '', error: null, savedAt: null })
      return
    }
    await this.store(text)
  }

  /**
   * Enqueues one commit of `value`, the form as it was when Save was pressed (the value as it is
   * now when not given), as upstream saved the form as submitted: what is typed after stays a
   * draft. The view reports the outcome.
   */
  async save(message?: string, value?: T): Promise<OpId> {
    clearTimeout(this.timer)
    const submitted = this.unreadable
      ? undefined
      : value !== undefined
        ? this.codec.encode(value)
        : this.typed
          ? this.codec.encode(this.state.value)
          : undefined
    try {
      // One task stores and commits the submitted text, so an edit stored meanwhile (typed
      // after Save was pressed) lands after the commit and stays a draft.
      return await this.enqueue(async () => {
        if (submitted !== undefined) {
          // The view echoing the submitted text must not replace what was typed since.
          if (this.codec.encode(this.state.value) !== submitted) this.typed = true
          await this.storeText(submitted)
        }
        if (this.state.rev === 0n)
          throw new Error('There are no changes to save.')
        for (let attempt = 0; ; attempt++) {
          try {
            const op = check(await this.transport.save(this.state.rev, message))
            this.set({ phase: 'saving', status: 'Saving…', outcome: undefined })
            // What was typed after Save was pressed is stored next, not after a pause: the
            // page may be left before one ends.
            if (this.typed) void this.flush().catch(() => {})
            return op
          } catch (error) {
            const newer = stale(error)
            if (newer === undefined || attempt + 1 >= REAPPLY_ATTEMPTS)
              throw error
            // Another tab stored a newer revision: store this tab's text over it, then save.
            this.set({ rev: newer })
            await this.store(this.codec.encode(this.state.value))
          }
        }
      })
    } catch (error) {
      this.requestAttention()
      throw error
    }
  }

  /** Settles a conflict with `merged` and saves it on GitHub's latest text (`entry.resolve`). */
  async resolve(merged: T, message?: string): Promise<OpId> {
    clearTimeout(this.timer)
    this.typed = true
    this.set({ value: merged })
    return this.enqueue(async () => {
      const text = this.codec.encode(merged)
      if (text !== this.stored) await this.store(text)
      const op = check(await this.transport.resolve(this.state.rev, message))
      this.set({ phase: 'saving', status: 'Saving…', outcome: undefined })
      return op
    })
  }

  /** Deletes the stored draft; refused while a save is under way. */
  async discard() {
    clearTimeout(this.timer)
    await this.enqueue(async () => {
      check(await this.transport.discard())
      this.stored = undefined
      this.typed = false
      this.unreadable = undefined
      this.set({
        value: this.state.baseline,
        rev: 0n,
        phase: 'editing',
        baseSha: this.mirrorSha,
        base: { value: this.state.baseline },
        latest: undefined,
        error: null,
        status: '',
        savedAt: null,
        ready: true,
      })
    })
  }

  requestAttention() {
    this.set({ attentionRevision: this.state.attentionRevision + 1 })
  }

  localError(error: unknown) {
    this.report(error)
  }

  /** The draft as a file: the stored text the configuration cannot read, or the current value. */
  download = () => {
    const text = this.unreadable ?? this.codec.encode(this.state.value)
    downloadDraft(text)
  }
}

export function downloadDraft(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'content-draft.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
