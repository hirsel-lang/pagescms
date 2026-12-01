// The Directory's typed views and browser calls (docs/DESIGN.md §2.4), by entry path. Each
// entry takes one record argument; a view's value and a call's reply are `Result[T, Refusal]`.
// Hand-written until `places/directory` exists (see ./iface.ts). A lane that builds a page
// owns the value types of the entries it reads and fills them in here.
import type {
  DirOp,
  Email,
  OpPhase,
  PlaceKey,
  Provider,
  RepoId,
  Source,
  AuthState,
} from './iface'

export interface RepoOpened {
  repo_id: RepoId
  place_key: PlaceKey
  source: Source
}

export interface OpProgress {
  phase: OpPhase
}

export interface DirectoryViews {
  me: { args: undefined; value: AuthState }
  dashboard: { args: undefined; value: unknown }
  account_settings: { args: undefined; value: unknown }
  admin_users: { args: { search: string; page: number }; value: unknown }
  admin_repos: { args: { search: string; page: number }; value: unknown }
  admin_allowlist: { args: { page: number }; value: unknown }
  op: { args: { op: DirOp }; value: OpProgress }
}

export interface DirectoryCalls {
  'account.update': { args: { name: string; image: string }; reply: undefined }
  'account.preferences': { args: unknown; reply: undefined }
  'account.language': { args: { locale: string }; reply: undefined }
  'account.complete_onboarding': { args: undefined; reply: undefined }
  'account.unlink': { args: { provider: Provider }; reply: undefined }
  'account.delete': { args: { email_confirmation: string }; reply: DirOp }
  'admin.allow_add': { args: unknown; reply: undefined }
  'admin.allow_add_emails': { args: { emails: string[] }; reply: undefined }
  'admin.allow_remove': { args: unknown; reply: undefined }
  'admin.revoke_all': { args: undefined; reply: { signed_out: boolean } }
  'admin.revoke_user': {
    args: { uid: string }
    reply: { signed_out: boolean }
  }
  'admin.reset_cache': { args: unknown; reply: undefined }
  'repos.search': {
    args: { query: string; owner: string | undefined }
    reply: unknown
  }
  'repos.installations': { args: undefined; reply: unknown }
  'repos.branches': { args: { repo: RepoId }; reply: unknown }
  'repos.branch_create': {
    args: { repo: RepoId; name: string; from: string }
    reply: undefined
  }
  'repos.open': { args: { owner: string; name: string }; reply: RepoOpened }
  'collab.invite': { args: { repo_id: RepoId; emails: Email[] }; reply: DirOp }
  'collab.remove': { args: { repo_id: RepoId; email: Email }; reply: DirOp }
  history: {
    args: { repo_id: RepoId; branch: string; path: string; page: number }
    reply: unknown
  }
}
