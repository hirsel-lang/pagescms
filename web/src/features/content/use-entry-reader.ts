// Reads an entry once, outside the page that edits it (a duplicate, a translation copy).
import { useCallback, useMemo } from 'react'
import { some, useRepoRead } from '#/place'
import { findContentSchema } from '#/shared/configuration-content'
import {
  partsText,
  useRepository,
} from '#/features/repository/repository-context'
import { entryData } from './entry-data'
import { collectionSchema } from '#/features/collections/collection-data'
import type { DuplicateSource } from '#/features/drafts/use-duplicate-entry'

export function useEntryReader() {
  const read = useRepoRead()
  const { branch, configuration } = useRepository()
  return useCallback(
    async (name: string, path: string) => {
      const schema = configuration && findContentSchema(configuration, name)
      if (!schema) throw new Error(`${name} was not found`)
      // A fixed file's file of one locale is the entry at that path (§2.5).
      const view = await read('entry.read', {
        branch,
        entry_id: { tag: 'Entry', values: [name, path] },
      })
      const sha = some(view.sha)?.hex ?? null
      return entryData(
        configuration!,
        schema,
        view.path,
        sha === null ? undefined : partsText(view.text),
        sha,
      )
    },
    [read, branch, configuration],
  )
}

/** What a duplicate of an entry of collection `name` reads. */
export function useDuplicateSource(name: string): DuplicateSource {
  const readEntry = useEntryReader()
  const { configuration, entryOps } = useRepository()
  return useMemo(
    () => ({
      configuration: configuration ?? undefined,
      entry: (path: string) => readEntry(name, path),
      collection: async ({ path, locale }) => {
        const collection = collectionSchema(
          configuration ?? {},
          name,
          path,
          locale,
          entryOps,
        )
        if (!collection) throw new Error(`${name} was not found`)
        return { ...collection, list: Boolean(collection.list) }
      },
    }),
    [configuration, entryOps, readEntry, name],
  )
}
