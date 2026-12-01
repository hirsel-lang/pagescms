// A Repo's typed views and browser calls (docs/DESIGN.md §2.5), by entry path. Each entry takes
// one record argument; a view's value and a call's reply are `Result[T, Refusal]`. Every view
// is `query_as` the bound Caller, so none takes a user. Hand-written until `places/repo`
// exists (see ./iface.ts). A lane that builds a page owns the value types of the entries it
// reads and fills them in here.
import type { CacheScope, DraftState, EntryId, OpId, Patch, Sha } from './iface'
import type { Option } from './wire'

export interface Paging {
  page: number
  size: number
}

/** `drafts[(uid, branch, entry)]` (iface `DraftRow`); `size` is the bytes of `Local`. */
export interface DraftRow {
  base_sha: Option<Sha>
  rev: bigint
  state: DraftState
  updated_ms: bigint
  size: bigint
  base_parts: number
  local_parts: number
  latest_parts: number
}

/**
 * The caller's draft of one entry as a view carries it (§5.5): the row and the `draft_parts` of
 * each slot in order, each at most `PART_MAX` bytes. `latest` is empty unless `Conflict`.
 */
export interface DraftView {
  row: DraftRow
  base: Uint8Array[]
  local: Uint8Array[]
  latest: Uint8Array[]
}

/** The draft part of the `entry`, `file` and `configuration` views. */
export interface WithDraft {
  draft: Option<DraftView>
}

/** One row of the `overview` view: a draft from `drafts.by_user_recent`, or a visit. */
export interface OverviewItem {
  entry_id: EntryId
  /** The visit's title; for a draft, the entry's title field when the mirror has one. */
  title: Option<string>
  updated_ms: bigint
}

export interface Overview {
  drafts: OverviewItem[]
  /** At most 50, newest first. */
  visits: OverviewItem[]
}

export interface RepoViews {
  shell: { args: { branch: string }; value: unknown }
  collection: {
    args: {
      branch: string
      name: string
      folder: string
      search: string
      sort: string
      dir: 'asc' | 'desc'
    } & Paging
    value: unknown
  }
  entry: { args: { branch: string; entry_id: EntryId }; value: WithDraft }
  file: { args: { branch: string; name: string }; value: WithDraft }
  media: {
    args: { branch: string; name: string; folder: string } & Paging
    value: unknown
  }
  references: {
    args: { branch: string; collection: string; search: string; page: number }
    value: unknown
  }
  translations: { args: { branch: string; entry_id: EntryId }; value: unknown }
  overview: { args: { branch: string }; value: Overview }
  collaborators: { args: undefined; value: unknown }
  configuration: { args: { branch: string }; value: WithDraft }
  cache_status: { args: { branch: string }; value: unknown }
  activity: {
    args: { branch: string; before: bigint | undefined; size: number }
    value: unknown
  }
  actions: { args: { branch: string; context: unknown }; value: unknown }
  action_statuses: {
    args: { branch: string; context: unknown }
    value: unknown
  }
}

export interface DraftKey {
  branch: string
  entry_id: EntryId
}

export interface RepoCalls {
  'draft.put': {
    args: { key: DraftKey; expected_rev: bigint; patch: Patch }
    /** The draft's revision; a `Part` before the last answers `expected_rev` unchanged. */
    reply: bigint
  }
  'draft.discard': { args: { key: DraftKey }; reply: undefined }
  'entry.save': {
    args: { key: DraftKey; rev: bigint; message: string | undefined }
    reply: OpId
  }
  /**
   * Settles a `Conflict` with `Local` at `rev`, or with `merged` (at most `FILE_MAX`) when given,
   * and saves it on the latest blob. Text above one call goes up as `draft.put` parts first.
   */
  'entry.resolve': {
    args: {
      key: DraftKey
      rev: bigint
      merged: Option<Uint8Array>
      message: string | undefined
    }
    reply: OpId
  }
  'entry.create': { args: unknown; reply: OpId }
  'entry.delete': { args: unknown; reply: OpId }
  'entry.rename': { args: unknown; reply: OpId }
  'entry.move': { args: unknown; reply: OpId }
  'entry.rename_plan': {
    args: { key: DraftKey; new_path: string }
    reply: unknown
  }
  'folder.create': { args: unknown; reply: OpId }
  'media.folder': { args: unknown; reply: OpId }
  'media.rename': { args: unknown; reply: OpId }
  'media.move': { args: unknown; reply: OpId }
  'media.delete': { args: unknown; reply: OpId }
  'config.save': { args: { branch: string; rev: bigint }; reply: OpId }
  'action.run': { args: unknown; reply: OpId }
  'action.cancel': { args: { run: string }; reply: OpId }
  'cache.refresh': {
    args: { branch: string; scope: CacheScope }
    reply: undefined
  }
  visit: {
    args: { branch: string; entry_id: EntryId; title: string }
    reply: undefined
  }
}
