// The SPA's one door to the two Places (docs/DESIGN.md §5.2). Pages import from `#/place`.
//
//   <DirectoryProvider place={await openDirectory()}>      the app, signed in
//     useDirectoryView('me', undefined)                     live AuthState
//     useDirectoryCall('account.update').run({...})         Settled<reply, Refusal>
//     <RepoProvider owner repo pending failed>              one Repo per repository route
//       useRepoView('collection', {branch, name, ...})      ViewState: pending | ready | refused | ended
//       useRepoCall('entry.save').run(args, {optimistic})
//       <InDirectory>…</InDirectory>                        Directory views inside a repository page
//
// Entries are named by path (`account.update`), take one record argument, and answer
// `Result[T, Refusal]`; `directory-api.ts` and `repo-api.ts` list them with their types.
export {
  authClient,
  emailOtp,
  signIn,
  signOut,
  unlinkAccount,
  type AuthError,
  type AuthResult,
} from './auth'
export type {
  DirectoryCalls,
  DirectoryViews,
  OpProgress,
  RepoOpened,
} from './directory-api'
export {
  argumentKey,
  refusalMessage,
  useDirectoryCall,
  useDirectoryView,
  useRepoCall,
  useRepoView,
  type CallState,
  type RunOptions,
  type ViewState,
} from './hooks'
export * from './iface'
export {
  acquireRepo,
  closeDirectory,
  openDirectory,
  openRepo,
  RepoOpenError,
  REPO_LINGER_MS,
  sharedDirectory,
  token,
  type PagesPlace,
} from './places'
export {
  DirectoryProvider,
  InDirectory,
  RepoProvider,
  useDirectoryPlace,
  useOptionalDirectoryPlace,
  useRepoOpened,
  useRepoOpening,
  useRepoPlace,
  type RepoOpening,
} from './providers'
export { readSession, refreshSession } from './session'
export type {
  DraftKey,
  DraftRow,
  DraftView,
  Overview,
  OverviewItem,
  Paging,
  RepoCalls,
  RepoViews,
  WithDraft,
} from './repo-api'
export {
  some,
  type Frozen,
  type Option,
  type Projection,
  type Result,
} from './wire'
