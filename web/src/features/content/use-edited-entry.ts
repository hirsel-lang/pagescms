// The entry or fixed file an editor page shows (docs/DESIGN.md §5.3): the Repo's `entry` or
// `file` view carries the mirror's text, the caller's draft and the newest outbox op on the path;
// the text is read against `.pages.yml` here (D6).
import { useMemo } from 'react'
import { some, useRepoView, type EntryId } from '#/place'
import { findContentSchema } from '#/shared/configuration-content'
import {
  partsText,
  useRepository,
} from '#/features/repository/repository-context'
import { entryData } from './entry-data'

/** Collection `name`'s entry at `path`, or fixed file `name` when `path` is undefined. */
export function useEditedEntry(name: string, path: string | undefined) {
  const { branch, configuration } = useRepository()
  const schema = configuration
    ? findContentSchema(configuration, name)
    : undefined
  const entryId = useMemo<EntryId>(
    () =>
      path === undefined
        ? { tag: 'File', value: name }
        : { tag: 'Entry', values: [name, path] },
    [name, path],
  )
  // A route is either kind for its whole life, so the hook order holds.
  const view =
    path === undefined
      ? useRepoView('file', { branch, name })
      : useRepoView('entry.read', { branch, entry_id: entryId })
  const value = view.status === 'ready' ? view.value : undefined
  const sha = value ? (some(value.sha)?.hex ?? null) : undefined
  const entry = useMemo(
    () =>
      value && schema && sha !== undefined
        ? entryData(
            configuration!,
            schema,
            value.path,
            sha === null ? undefined : partsText(value.text),
            sha,
          )
        : undefined,
    // The text changes only with its blob.
    [configuration, schema, value?.path, sha],
  )
  return {
    view,
    schema,
    entryId,
    entry,
    draft: value?.draft,
    pending: value ? some(value.pending) : undefined,
  }
}
