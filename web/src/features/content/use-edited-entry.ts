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

/**
 * Collection `name`'s entry at `path`, or fixed file `name` when `path` is undefined: its file of
 * `locale` when it keeps one per locale, its default one otherwise.
 */
export function useEditedEntry(
  name: string,
  path: string | undefined,
  locale?: string,
) {
  const { branch, configuration } = useRepository()
  const schema = configuration
    ? findContentSchema(configuration, name)
    : undefined
  // A route is either kind for its whole life, so the hook order holds.
  const view =
    path === undefined
      ? useRepoView('file', {
          branch,
          name,
          locale:
            locale === undefined
              ? { tag: 'None' }
              : { tag: 'Some', value: locale },
        })
      : useRepoView('entry.read', {
          branch,
          entry_id: { tag: 'Entry', values: [name, path] },
        })
  const value = view.status === 'ready' ? view.value : undefined
  // The view names the id its draft is kept under: `File(name)` is the fixed file in its default
  // locale, and its file of another locale is the entry at that path (§2.5).
  const at = path ?? (value?.id.tag === 'Entry' ? value.id.values[1] : undefined)
  const entryId = useMemo<EntryId>(
    () =>
      at === undefined
        ? { tag: 'File', value: name }
        : { tag: 'Entry', values: [name, at] },
    [name, at],
  )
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
