// Reads an entry once, outside the page that edits it (a duplicate, a translation copy).
import { useCallback } from 'react'
import { some, useRepoRead } from '#/place'
import { findContentSchema } from '#/shared/configuration-content'
import {
  partsText,
  useRepository,
} from '#/features/repository/repository-context'
import { entryData } from './entry-data'

export function useEntryReader() {
  const read = useRepoRead()
  const { branch, configuration } = useRepository()
  return useCallback(
    async (name: string, path: string) => {
      const schema = configuration && findContentSchema(configuration, name)
      if (!schema) throw new Error(`${name} was not found`)
      const view =
        schema.type === 'file'
          ? await read('file', { branch, name })
          : await read('entry', {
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
