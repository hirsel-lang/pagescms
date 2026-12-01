// The entries a create, delete, rename or move from this tab is still changing (docs/DESIGN.md
// §5.3). They come from the client's own queue of unanswered calls (CLIENT-SPEC §6), so the rows
// read changed on any page of the collection until the Repo answers; the page keeps no list.
import { useMemo } from 'react'
import { some, usePendingRepoCalls, useRepoView, type EntryId } from '#/place'
import { useRepository } from '#/features/repository/repository-context'
import { joinParts } from '#/features/drafts/draft-text'
import { entryData } from '#/features/content/entry-data'
import { getEntryTitle } from '#/features/editor/entry-title'
import type { CollectionItem, CollectionSchema } from './collection-data'

function parentOf(path: string) {
  const separator = path.lastIndexOf('/')
  return separator === -1 ? '' : path.slice(0, separator)
}

function nameOf(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** Each pending create into `collection`'s shown folder on `branch`: its path and draft. */
export function usePendingCreations(
  branch: string,
  collection: CollectionSchema,
): ReadonlyMap<string, EntryId> {
  const pairs = usePendingRepoCalls('entry.create').flatMap(
    ({ key: draft, path }): [string, string][] =>
      draft.branch === branch &&
      draft.entry_id.tag === 'New' &&
      draft.entry_id.values[0] === collection.name &&
      parentOf(path) === collection.path
        ? [[path, draft.entry_id.values[1]]]
        : [],
  )
  // The queue is read anew on each render; the map changes only when the creates do.
  const signature = JSON.stringify(pairs)
  return useMemo(
    () =>
      new Map(
        (JSON.parse(signature) as [string, string][]).map(
          ([path, ulid]): [string, EntryId] => [
            path,
            { tag: 'New', values: [collection.name, ulid] },
          ],
        ),
      ),
    [signature, collection.name],
  )
}

/** `rows` with a row for each pending create the listing does not hold yet, first. */
export function withCreations(
  rows: CollectionItem[],
  creating: ReadonlyMap<string, EntryId>,
): CollectionItem[] {
  if (!creating.size) return rows
  const listed = new Set(rows.map((row) => row.path))
  const added = [...creating.keys()]
    .filter((path) => !listed.has(path))
    .map((path): CollectionItem => ({
      type: 'file',
      sha: null,
      name: nameOf(path),
      path,
      parentPath: parentOf(path),
      isNode: false,
      fields: { name: nameOf(path) },
    }))
  return added.length ? [...added, ...rows] : rows
}

/**
 * Each pending delete, rename or move of a file of collection `name` on `branch`: where the file
 * goes, or `null` when it goes away. The Repo's answer (and the commit it queues) takes over.
 */
export function usePendingPathChanges(
  branch: string,
  name: string,
): ReadonlyMap<string, string | null> {
  const ours = (call: { branch: string; collection: string }) =>
    call.branch === branch && call.collection === name
  const pairs: [string, string | null][] = [
    ...usePendingRepoCalls('entry.delete')
      .filter(ours)
      .map((call): [string, null] => [call.file.path, null]),
    ...[
      ...usePendingRepoCalls('entry.rename'),
      ...usePendingRepoCalls('entry.move'),
    ]
      .filter(ours)
      .map((call): [string, string] => [call.file.path, call.new_path]),
  ]
  const signature = JSON.stringify(pairs)
  return useMemo(
    () => new Map(JSON.parse(signature) as [string, string | null][]),
    [signature],
  )
}

/** `rows` as they read once the pending path changes land: moved, renamed or gone. */
export function withPathChanges(
  rows: CollectionItem[],
  changes: ReadonlyMap<string, string | null>,
): CollectionItem[] {
  if (!changes.size) return rows
  return rows.flatMap((row): CollectionItem[] => {
    if (row.type !== 'file' || !changes.has(row.path)) return [row]
    const destination = changes.get(row.path)
    return destination
      ? [
          {
            ...row,
            name: nameOf(destination),
            path: destination,
            parentPath: parentOf(destination),
          },
        ]
      : []
  })
}

/** The title of a pending create, read from the draft it commits. */
export function CreatingTitle({
  collection,
  entryId,
  path,
}: {
  collection: CollectionSchema
  entryId: EntryId
  path: string
}) {
  const { branch, configuration } = useRepository()
  const view = useRepoView('entry.read', { branch, entry_id: entryId })
  const draft = view.status === 'ready' ? some(view.value.draft) : undefined
  const text = draft ? joinParts(draft.local) : undefined
  const title = useMemo(() => {
    if (text === undefined) return undefined
    const data = entryData(
      configuration ?? {},
      collection.schema,
      path,
      text,
      null,
    )
    return 'content' in data
      ? getEntryTitle({
          content: data.content,
          filename: nameOf(path),
          primaryField: collection.primaryField,
        })
      : undefined
  }, [text, configuration, collection, path])
  return <>{title ?? nameOf(path)}</>
}
