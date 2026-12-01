// The Directory's typed views and browser calls (docs/DESIGN.md §2.4), by entry path. Each
// entry takes one record argument; a view's value and a call's reply are `Result[T, Refusal]`.
// Hand-written until `places/directory` exists (see ./iface.ts). The value types follow `iface/`
// (`rows.hirsel` `Preferences`, `wire.hirsel` `AccountKind` and `Selection`) and lane K1's
// kernel records (`AdminUsers`, `AllowPage`), with the caller's own `uid` left out of every
// argument: the Directory reads it from the session.
import type {
  AuthState,
  DirOp,
  Email,
  OpPhase,
  PlaceKey,
  Provider,
  RepoId,
  Source,
  Uid,
} from './iface'
import type { Option } from './wire'

/** One commit that changed a path, newest first (GitHub's commits API, through the Token). */
export interface HistoryCommit {
  sha: string
  url: string
  author_name: string
  author_login: Option<string>
  authored_ms: Option<bigint>
}

export interface RepoOpened {
  repo_id: RepoId
  place_key: PlaceKey
  source: Source
}

export interface OpProgress {
  phase: OpPhase
}

// ---- Accounts and repositories (§2.4 `dashboard`, `repos.*`) -------------------------------

export type AccountKind = { tag: 'Organization' } | { tag: 'Person' }
export type Selection = { tag: 'All' } | { tag: 'Selected' }

/**
 * An account the user can open repositories in: an App installation the user's GitHub token
 * sees, or (`collaborator_only`) the owner of a repository the user was invited to by email.
 */
export interface RepoAccount {
  login: string
  kind: AccountKind
  selection: Selection
  installation_id: bigint
  collaborator_only: boolean
}

/** One repository of `repos.search`: GitHub's answer for the caller's token, push access only. */
export interface RepoSummary {
  id: RepoId
  owner: string
  name: string
  private: boolean
  default_branch: Option<string>
  updated_ms: Option<bigint>
}

/** A repository the user reaches through an invitation (`memberships`). */
export interface SharedProject {
  repo_id: RepoId
  owner: string
  name: string
}

/** The `dashboard` view. The user and `is_admin` are the `me` view's. */
export interface Dashboard {
  accounts: RepoAccount[]
  github_connected: boolean
  app_install_available: boolean
}

// ---- Account (§2.4 `account_settings`, `account.*`, §3.2) ----------------------------------

export type NewTranslations =
  { tag: 'Ask' } | { tag: 'Blank' } | { tag: 'Copy' }

/** `iface.Preferences`. */
export interface Preferences {
  new_translations: NewTranslations
}

/** The `account_settings` view. `accounts` are the installations only (no collaborator rows). */
export interface AccountSettings {
  preferences: Preferences
  language: Option<string>
  github_connected: boolean
  github_available: boolean
  app_install_available: boolean
  github_manage_url: Option<string>
  accounts: RepoAccount[]
  shared: SharedProject[]
}

// ---- Admin (§2.4 `admin_*`, `admin.*`) -----------------------------------------------------

/** Upstream `ADMIN_PAGE_SIZE`: rows per page of every admin view. */
export const ADMIN_PAGE_SIZE = 10

export interface AdminUser {
  id: Uid
  name: string
  email: Email
  email_verified: boolean
  github_login: Option<string>
  github_linked: boolean
  sessions: bigint
  created_ms: bigint
  updated_ms: bigint
}

/** `total` counts every user, `matching` the users the search keeps. `page` is 1-based. */
export interface AdminUsers {
  users: AdminUser[]
  total: bigint
  matching: bigint
  page: bigint
  pages: bigint
}

export interface AdminRepo {
  id: RepoId
  owner: string
  name: string
  last_opened_ms: Option<bigint>
  collaborators: bigint
}

export interface AdminRepos {
  repos: AdminRepo[]
  matching: bigint
  page: bigint
  pages: bigint
}

export type AllowKind =
  { tag: 'Address' } | { tag: 'Domain' } | { tag: 'Pattern' }

export interface AllowRule {
  id: string
  kind: AllowKind
  value: string
  created_ms: bigint
}

export interface AllowPage {
  rules: AllowRule[]
  total: bigint
  page: bigint
  pages: bigint
}

export type CacheTarget =
  { tag: 'All' } | { tag: 'Content' } | { tag: 'Configuration' }

// ---- Entries ------------------------------------------------------------------------------

export interface DirectoryViews {
  me: { args: undefined; value: AuthState }
  dashboard: { args: undefined; value: Dashboard }
  account_settings: { args: undefined; value: AccountSettings }
  admin_users: {
    args: { search: string; page: bigint }
    value: AdminUsers
  }
  admin_repos: {
    args: { search: string; page: bigint }
    value: AdminRepos
  }
  admin_allowlist: {
    args: { search: string; page: bigint }
    value: AllowPage
  }
  op: { args: { op: DirOp }; value: OpProgress }
}

export interface DirectoryCalls {
  /** `image`: `None` keeps the picture; `Some("")` removes it. Completes onboarding. */
  'account.update': {
    args: { name: string; image: Option<string> }
    reply: undefined
  }
  'account.preferences': {
    args: { preferences: Preferences }
    reply: undefined
  }
  'account.language': { args: { language: string }; reply: undefined }
  'account.complete_onboarding': { args: undefined; reply: undefined }
  'account.unlink': { args: { provider: Provider }; reply: undefined }
  'account.delete': { args: { email_confirmation: string }; reply: DirOp }
  'admin.allow_add': {
    args: { kind: AllowKind; value: string }
    reply: undefined
  }
  /** The admin's pasted list, one address per line or comma; the Directory parses it. */
  'admin.allow_add_emails': { args: { emails: string }; reply: undefined }
  'admin.allow_remove': { args: { id: string }; reply: undefined }
  'admin.revoke_all': { args: undefined; reply: { signed_out: boolean } }
  'admin.revoke_user': {
    args: { uid: Uid }
    reply: { signed_out: boolean }
  }
  'admin.reset_cache': { args: { target: CacheTarget }; reply: undefined }
  'repos.search': {
    args: { account: RepoAccount; query: string }
    reply: RepoSummary[]
  }
  /** Creates `account/name` from the template repository; answers its default branch. */
  'repos.from_template': {
    args: {
      account: RepoAccount
      name: string
      template_owner: string
      template_name: string
    }
    reply: { owner: string; name: string; default_branch: string }
  }
  'repos.installations': { args: undefined; reply: RepoAccount[] }
  'repos.branches': { args: { repo: RepoId }; reply: unknown }
  'repos.branch_create': {
    args: { repo: RepoId; name: string; from: string }
    reply: undefined
  }
  'repos.open': { args: { owner: string; name: string }; reply: RepoOpened }
  'collab.invite': { args: { repo_id: RepoId; emails: Email[] }; reply: DirOp }
  'collab.remove': { args: { repo_id: RepoId; email: Email }; reply: DirOp }
  /** One page of the commits that changed `path`; an empty page ends the history. */
  history: {
    args: { repo_id: RepoId; branch: string; path: string; page: number }
    reply: HistoryCommit[]
  }
}
