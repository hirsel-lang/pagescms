// TypeScript mirror of the `iface/` types the browser sees (iface/iface.hirsel, rows.hirsel,
// wire.hirsel), in the shape `hirsel sdk ts` gives them (see ./wire.ts). Written by hand:
// `hirsel sdk ts` generates from a Place program, and until `places/directory` and
// `places/repo` exist (M1) there is none to generate from. When they do, these types are
// replaced by the generated `codec` types and this file is deleted.
import type { Option } from './wire'

export const FILE_MAX = 524288n
export const PART_MAX = 32768n

export interface Uid {
  ulid: string
}
export interface RepoId {
  id: bigint
}
export interface Email {
  lower: string
}
export interface Sha {
  hex: string
}
export interface OpId {
  n: bigint
}
export interface DirOp {
  ulid: string
}
export interface PlaceKey {
  text: string
}

export type EntryId =
  | { tag: 'Entry'; values: [collection: string, path: string] }
  | { tag: 'File'; value: string }
  | { tag: 'New'; values: [collection: string, ulid: string] }
  | { tag: 'Config' }

/** Why a kernel refused a call or view. A `string` payload is the sentence the SPA shows. */
export type Refusal =
  | { tag: 'Unauthenticated' }
  | { tag: 'PermissionDenied'; value: string }
  | { tag: 'NotFound'; value: string }
  | { tag: 'Invalid'; value: string }
  | { tag: 'Stale'; value: bigint }
  | { tag: 'Conflict'; value: string }
  | { tag: 'Busy'; value: string }
  | { tag: 'RateLimited'; values: [retryAfterSeconds: number, message: string] }
  | { tag: 'TooLarge'; value: bigint }
  | { tag: 'Unavailable'; value: string }
  | { tag: 'Capacity' }
  | { tag: 'Retired' }
  | { tag: 'Purged' }

/** The `code` of an auth raw route's `{code, message}` error body (§3.2–3.5). */
export type AuthErrorCode =
  | 'SESSION_NOT_FRESH'
  | 'FAILED_TO_UNLINK_LAST_ACCOUNT'
  | 'ACCOUNT_NOT_FOUND'
  | 'OTP_EXPIRED'
  | 'INVALID_OTP'
  | 'TOO_MANY_ATTEMPTS'
  | 'NOT_ALLOWED'
  | 'ACCESS_DENIED'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_NOT_LINKED'
  | 'INVALID_EMAIL'
  | 'TOO_MANY_EMAILS'
  | 'TOO_MANY_REQUESTS'
  | 'MAIL_UNAVAILABLE'
  | 'REAUTHENTICATION_REQUIRED'
  | 'CREDENTIALS_EXPIRED'

export type Provider = { tag: 'GitHub' } | { tag: 'Google' }

export interface Methods {
  github: boolean
  google: boolean
  email: boolean
}

export interface AuthUser {
  id: Uid
  name: string
  email: Email
  image: string
  github_username: Option<string>
}

/** The value of the Directory's `me` view. */
export interface AuthState {
  user: Option<AuthUser>
  is_admin: boolean
  profile_completed: boolean
  methods: Methods
  locale: string
  local_data_receipt: Option<string>
}

export type Source = { tag: 'User' } | { tag: 'Installation' }

export type SyncState =
  | { tag: 'Fresh'; value: Sha }
  | { tag: 'Syncing'; value: Sha }
  | { tag: 'Failed'; value: string }

export type DraftState =
  | { tag: 'Editing' }
  | { tag: 'Saving'; values: [op: OpId, rev: bigint] }
  | { tag: 'Conflict'; value: Sha }

/** The text of a `draft.put`: `Part(n, of, bytes)` above 128 KiB, each at most `PART_MAX`. */
export type Patch =
  | { tag: 'Whole'; value: Uint8Array }
  | { tag: 'Part'; values: [n: number, of: number, bytes: Uint8Array] }

export type CacheScope =
  { tag: 'Content' } | { tag: 'Configuration' } | { tag: 'All' }

export type RunStatus =
  | { tag: 'Dispatching' }
  | { tag: 'Requested' }
  | { tag: 'Queued' }
  | { tag: 'InProgress' }
  | { tag: 'Completed' }
  | { tag: 'Failed' }

export type OpPhase =
  | { tag: 'Running'; value: number }
  | { tag: 'Succeeded' }
  | { tag: 'Failed'; value: string }

export type NodeKind = { tag: 'File' } | { tag: 'Dir' }

export interface BranchRow {
  head: Sha
  protected: Option<boolean>
  sync: SyncState
  synced_ms: bigint
}

export type DirStatus =
  { tag: 'Fresh' } | { tag: 'Refreshing' } | { tag: 'Failed' }

/** `dir_meta[(branch, area, parent_path)]`. */
export interface DirMetaRow {
  commit_sha: Option<Sha>
  refreshed_ms: bigint
  status: DirStatus
  error: Option<string>
}

export type FieldValue =
  | { tag: 'Null' }
  | { tag: 'Bool'; value: boolean }
  | { tag: 'Int'; value: bigint }
  | { tag: 'Float'; value: number }
  | { tag: 'Text'; value: string }
  | { tag: 'Many'; value: FieldValue[] }

export interface FieldCell {
  name: string
  value: FieldValue
}

/** `entries[(branch, collection, path)]`: the listing fields the collection's `view` names. */
export interface EntryRow {
  sha: Sha
  fields: FieldCell[]
  parse_error: Option<string>
  commit_ms: Option<bigint>
}

export type ActivityKind =
  | { tag: 'Added' }
  | { tag: 'Edited' }
  | { tag: 'Uploaded' }
  | { tag: 'Deleted' }
  | { tag: 'Renamed' }
  | { tag: 'Invited' }
  | { tag: 'Removed' }
  | { tag: 'Updated' }
  | { tag: 'Run' }

export type ActivityArea =
  | { tag: 'Collection' }
  | { tag: 'File' }
  | { tag: 'Media' }
  | { tag: 'Configuration' }
  | { tag: 'Collaborator' }
  | { tag: 'Permissions' }
  | { tag: 'Action' }

/** `activity[(branch, occurred_ms, id)]`; branch `""` is repository-wide. */
export interface ActivityRow {
  kind: ActivityKind
  area: ActivityArea
  subject: string
  path: string
  previous_path: Option<string>
  actor: Option<string>
  actor_image: Option<string>
  actor_id: Option<Uid>
  title: Option<string>
  commit_sha: Option<Sha>
  origin: { tag: 'Cms' } | { tag: 'GitHub' }
}

export type ActionValue =
  | { tag: 'Str'; value: string }
  | { tag: 'Num'; value: number }
  | { tag: 'Flag'; value: boolean }

export type ContextKind =
  | { tag: 'Repository' }
  | { tag: 'Collection' }
  | { tag: 'Entry' }
  | { tag: 'File' }
  | { tag: 'Media' }

export interface ActionContext {
  kind: ContextKind
  name: Option<string>
  path: Option<string>
  data: { name: string; value: ActionValue }[]
}

/** `action_runs[run_key]`. */
export interface ActionRunRow {
  ref_name: string
  workflow: string
  workflow_run_id: Option<bigint>
  action_name: string
  context: ActionContext
  status: RunStatus
  conclusion: Option<string>
  html_url: Option<string>
  triggered_by: Uid
  failure: Option<string>
  created_ms: bigint
  updated_ms: bigint
}

/** One problem found in a `.pages.yml`. `path` is the dotted YAML path, empty for the root. */
export interface ConfigError {
  path: string
  message: string
}

export type NavKind =
  { tag: 'Group' } | { tag: 'Collection' } | { tag: 'File' } | { tag: 'Media' }

export interface NavNode {
  kind: NavKind
  name: string
  label: string
  icon: Option<string>
  items: NavNode[]
}

/** The sidebar tree of the typed `Config`, already filtered to what the caller may see. */
export interface Navigation {
  content: NavNode[]
  media: NavNode[]
}
