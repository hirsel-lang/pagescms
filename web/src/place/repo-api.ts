// A Repo's typed views and browser calls (docs/DESIGN.md §2.5), by entry path. Each entry takes
// one record argument; a view's value and a call's reply are `Result[T, Refusal]`. Every view
// is `query_as` the bound Caller, so none takes a user. Hand-written until `places/repo`
// exists (see ./iface.ts). A lane that builds a page owns the value types of the entries it
// reads and fills them in here: the page, row and view shapes follow the kernel's (`kernel/repo`),
// and the view value the kernels do not build yet (`actions`) follows §2.5's "Returns" column.
import type {
  ActionContext,
  ActionInputValue,
  ActionRunRow,
  ActivityRow,
  CacheScope,
  ConfigError,
  DeadReason,
  DraftState,
  Email,
  EntryId,
  EntryOps,
  EntryRow,
  MediaOps,
  Navigation,
  NodeKind,
  OpId,
  OpKind,
  Order,
  Patch,
  RepoId,
  Role,
  Sha,
  Source,
  SyncState,
  Uid,
} from './iface'
import type { Option } from './wire'

/** `page` counts from 0; `size` is at most what keeps the first image under one frame (§7.3 P1). */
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

/** Text held as `file_parts` / `draft_parts` rows of at most `PART_MAX` bytes, in order. */
export type Parts = Uint8Array[]

/** What the caller may do on this repository: their capability set (§3.7 "Roles"). */
export interface Permissions {
  /** Edit `.pages.yml`, manage the cache and collaborators. */
  manage: boolean
  /** Push access of the caller's own GitHub account (`source = User`). */
  push: boolean
  /** What their role allows on entries the configuration lets anyone change. */
  entry: EntryOps
  /** The same for media. */
  media: MediaOps
  /** The configured actions this caller may run. */
  runnable: string[]
}

/** The `shell` view: what the repository layout needs on every page of a branch. */
export interface Shell {
  repo_id: RepoId
  owner: string
  name: string
  default_branch: string
  source: Source
  /** The branches the caller may open; the default branch first. */
  branches: string[]
  /** `branch` is one of them. */
  branch_exists: boolean
  sync: Option<SyncState>
  /** The blob of `.pages.yml` on the branch; `None` when the file does not exist. */
  config_sha: Option<Sha>
  /** Problems of that file; non-empty means the configuration is invalid. */
  config_errors: ConfigError[]
  navigation: Navigation
  permissions: Permissions
}

export type CollectionItem =
  | { tag: 'Dir'; value: string }
  | { tag: 'Entry'; values: [path: string, row: EntryRow] }

/** `total` counts every item that matches, on every page. */
export interface CollectionPage {
  items: CollectionItem[]
  total: bigint
}

export interface MediaItem {
  path: string
  sha: Sha
  size: bigint
  kind: NodeKind
}

export interface MediaPage {
  items: MediaItem[]
  total: bigint
}

/** A mirrored file of the content areas. */
export interface CacheFile {
  path: string
  sha: Sha
  /** The last commit that changed it, when the mirror knows it. */
  commit_sha: Option<Sha>
}

/** The `cache_status` view: what the mirror holds for the branch and one page of its files. */
export interface CacheStatus {
  files: bigint
  directories: bigint
  /** `.pages.yml` as last read from GitHub. */
  configuration: Option<{ sha: Sha; checked_ms: bigint }>
  /** The files whose path contains `search`, by path. */
  items: CacheFile[]
  total: bigint
}

/** One row of the feed with its key; `id` breaks ties within a millisecond. */
export interface ActivityItem {
  branch: string
  at_ms: bigint
  id: bigint
  row: ActivityRow
}

/** The state of the newest outbox op on this path, while it is not done. */
export type PendingOp =
  | { tag: 'Queued'; value: OpId }
  | { tag: 'Running'; value: OpId }
  | { tag: 'Failed'; values: [op: OpId, message: string] }

/** One of the caller's commits that ended without landing (the `failed_ops` view). */
export interface FailedOp {
  op: OpId
  kind: OpKind
  /** The path of its first file. */
  path: string
  reason: DeadReason
  created_ms: bigint
}

/** The `entry` and `file` views: the mirror's text of one path (the caller's draft is §5.5's). */
export interface EntryView {
  /**
   * The id the entry is drafted and saved under. It is the id asked for, except for a fixed
   * file in a locale other than its default, which is `Entry(name, path)`.
   */
  id: EntryId
  path: string
  /** `None` for a `New` entry and for a path the mirror does not hold. */
  sha: Option<Sha>
  text: Parts
  pending: Option<PendingOp>
}

/** The `configuration` view: `.pages.yml` as text and its problems. */
export interface ConfigurationView {
  sha: Option<Sha>
  text: Parts
  errors: ConfigError[]
}

export interface ActionRunItem {
  run_key: string
  row: ActionRunRow
}

export interface ReferenceOption {
  path: string
  row: EntryRow
}

export interface ReferencePage {
  items: ReferenceOption[]
  total: bigint
}

export interface Translation {
  locale: string
  path: string
  sha: Sha
}

/** Whether a member has an account yet: `Invited` until a verified user is bound to the row. */
export type InviteState = { tag: 'Invited' } | { tag: 'Joined'; value: Uid }

/**
 * One row of the `collaborators` view, in email order. `name` is the user's own name once the
 * repository admitted them, else the invitation's; `image` is that user's avatar.
 */
export interface Member {
  email: Email
  name: Option<string>
  image: Option<string>
  state: InviteState
  role: Role
  created_ms: bigint
}

export interface RepoViews {
  shell: { args: { branch: string }; value: Shell }
  collection: {
    args: {
      branch: string
      name: string
      folder: string
      /** The translation listed; `None` is the collection's default locale. */
      locale: Option<string>
      search: string
      sort: string
      dir: Order
    } & Paging
    value: CollectionPage
  }
  'entry.read': {
    args: { branch: string; entry_id: EntryId }
    value: EntryView & WithDraft
  }
  file: {
    /** `locale`: which file of a fixed file kept one per locale; `None` is its default. */
    args: { branch: string; name: string; locale: Option<string> }
    value: EntryView & WithDraft
  }
  'media.list': {
    /**
     * `search` keeps names containing it; `sort` is `name` (also when empty) or `size`.
     * `extensions` keeps only the files with one of them; the root's `extensions` always apply.
     */
    args: {
      branch: string
      name: string
      folder: string
      search: string
      extensions: Option<string[]>
      sort: string
      dir: Order
    } & Paging
    value: MediaPage
  }
  references: {
    args: { branch: string; collection: string; search: string; page: number }
    value: ReferencePage
  }
  /**
   * The entries of `collection` whose `field` (a listed field, `name` or `path`) is one of
   * `values`, at most 25, by path: the options a reference field's stored values name.
   */
  references_lookup: {
    args: {
      branch: string
      collection: string
      field: string
      values: string[]
    }
    value: ReferencePage
  }
  translations: {
    args: { branch: string; entry_id: EntryId }
    value: Translation[]
  }
  overview: { args: { branch: string }; value: Overview }
  collaborators: { args: undefined; value: Member[] }
  configuration: {
    args: { branch: string }
    value: ConfigurationView & WithDraft
  }
  cache_status: {
    args: { branch: string; search: string } & Paging
    value: CacheStatus
  }
  activity: {
    args: {
      branch: string
      before: Option<[at_ms: bigint, id: bigint]>
      size: number
    }
    value: ActivityItem[]
  }
  /** The runs in `context`, newest first, at most 100; a `Repository` context names no
   * resource and lists every run on the branch. */
  actions: {
    args: { branch: string; context: ActionContext }
    value: ActionRunItem[]
  }
  /** The caller's commits on the branch that ended without landing, newest first, at most 20. */
  failed_ops: { args: { branch: string }; value: FailedOp[] }
  /** The latest run of each configured action in `context`. */
  action_statuses: {
    args: { branch: string; context: ActionContext }
    value: ActionRunItem[]
  }
}

export interface DraftKey {
  branch: string
  entry_id: EntryId
}

/** A path and the blob the author saw there; the commit is refused as a conflict otherwise. */
export interface Based {
  path: string
  sha: Sha
}

export interface RepoCalls {
  'draft.put': {
    args: { key: DraftKey; expected_rev: bigint; patch: Patch }
    /** The draft's revision; a `Part` before the last answers `expected_rev` unchanged. */
    reply: bigint
  }
  'draft.discard': { args: { key: DraftKey }; reply: undefined }
  'entry.save': {
    args: { key: DraftKey; rev: bigint; message: Option<string> }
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
      message: Option<string>
    }
    reply: OpId
  }
  /**
   * Commits a `New` draft at `path`, or, when `path` is taken, at the copy numbered at byte
   * `number_at` (`hello-1.md`). The reply says which.
   */
  'entry.create': {
    args: {
      key: DraftKey
      rev: bigint
      path: string
      number_at: number
      message: Option<string>
    }
    reply: { op: OpId; path: string }
  }
  'entry.delete': {
    args: { branch: string; collection: string; file: Based }
    reply: OpId
  }
  'entry.rename': {
    args: {
      branch: string
      collection: string
      file: Based
      new_path: string
      rewrite_references: boolean
    }
    reply: OpId
  }
  'entry.move': {
    args: { branch: string; collection: string; file: Based; new_path: string }
    reply: OpId
  }
  /** The files a rename moves together (the entry and its translations), the entry first. */
  'entry.rename_plan': {
    args: {
      branch: string
      collection: string
      path: string
      new_path: string
    }
    reply: { path: string; new_path: string }[]
  }
  'folder.create': {
    args: { branch: string; collection: string; path: string }
    reply: OpId
  }
  'media.folder': {
    args: { branch: string; media: string; path: string }
    reply: OpId
  }
  'media.rename': {
    args: { branch: string; media: string; file: Based; new_path: string }
    reply: OpId
  }
  'media.move': {
    args: { branch: string; media: string; file: Based; new_path: string }
    reply: OpId
  }
  'media.delete': {
    args: { branch: string; media: string; file: Based }
    reply: OpId
  }
  'config.save': { args: { branch: string; rev: bigint }; reply: OpId }
  'action.run': {
    args: {
      branch: string
      action: string
      context: ActionContext
      inputs: ActionInputValue[]
    }
    reply: { run_key: string; op: OpId }
  }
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
