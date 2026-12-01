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

export type OpPhase =
  | { tag: 'Running'; value: number }
  | { tag: 'Succeeded' }
  | { tag: 'Failed'; value: string }
