// A Repo's typed views and browser calls (docs/DESIGN.md §2.5), by entry path. Each entry takes
// one record argument; a view's value and a call's reply are `Result[T, Refusal]`. Every view
// is `query_as` the bound Caller, so none takes a user. Hand-written until `places/repo`
// exists (see ./iface.ts). A lane that builds a page owns the value types of the entries it
// reads and fills them in here.
import type { CacheScope, EntryId, OpId, Patch } from './iface'

export interface Paging {
  page: number
  size: number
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
  entry: { args: { branch: string; entry_id: EntryId }; value: unknown }
  file: { args: { branch: string; name: string }; value: unknown }
  media: {
    args: { branch: string; name: string; folder: string } & Paging
    value: unknown
  }
  references: {
    args: { branch: string; collection: string; search: string; page: number }
    value: unknown
  }
  translations: { args: { branch: string; entry_id: EntryId }; value: unknown }
  overview: { args: { branch: string }; value: unknown }
  collaborators: { args: undefined; value: unknown }
  configuration: { args: { branch: string }; value: unknown }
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
    reply: { rev: bigint }
  }
  'draft.discard': { args: { key: DraftKey }; reply: undefined }
  'entry.save': {
    args: { key: DraftKey; rev: bigint; message: string | undefined }
    reply: OpId
  }
  'entry.resolve': {
    args: { key: DraftKey; rev: bigint; merged: Patch }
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
