import { useCallback, useRef } from 'react'
import { useLingui } from '@lingui/react/macro'
import { useRouter } from '@tanstack/react-router'
import { useRepoCall } from '#/place'
import { canonicalEntryPath } from '#/lib/i18n'
import { notifyError } from '#/lib/notifications'
import {
  collectionDirectoryPath,
  findContentSchema,
} from '#/shared/configuration-content'
import { getGitParentPath } from '#/shared/git-path'
import {
  duplicateEntryDraft,
  type CreationCollection,
  type DuplicatedEntry,
} from './collection-creation'

/**
 * What a duplicate reads, from the page's own Repo views: the configuration, the entry it copies,
 * and the listing of the folder the copy is created in.
 */
export interface DuplicateSource {
  configuration: Record<string, unknown> | undefined
  entry(path: string): Promise<
    DuplicatedEntry & {
      operations: { create: boolean }
      i18n?: { scheme: string } | null
      locale?: string | null
    }
  >
  collection(request: {
    path: string | undefined
    locale: string | undefined
  }): Promise<CreationCollection & { operations: { create: boolean } }>
}

/** Copies an entry into the draft of a new entry and opens its create page. */
export function useDuplicateEntry(
  coordinates: { owner: string; repo: string; branch: string; name: string },
  source: DuplicateSource,
  locale?: string,
) {
  const router = useRouter()
  const put = useRepoCall('draft.put')
  const pending = useRef(false)
  const { t } = useLingui()
  const failure = t({ message: 'Could not duplicate entry.' })
  const { owner, repo, branch, name } = coordinates
  return useCallback(
    async ({ path }: { path: string }) => {
      if (pending.current) return
      pending.current = true
      const origin = router.state.location.href
      try {
        const entry = await source.entry(path)
        if (!entry.operations.create || !entry.sha)
          throw new Error('Creating this content is disabled')
        const schema =
          source.configuration && findContentSchema(source.configuration, name)
        if (schema?.type !== 'collection')
          throw new Error('Collection not found')
        const canonical = canonicalEntryPath(schema, path)
        const template =
          typeof schema.filename === 'string' ? schema.filename : ''
        let parent = template.startsWith('/')
          ? collectionDirectoryPath(schema)
          : getGitParentPath(canonical)
        // The create form reapplies the template's folders beneath the selected parent.
        const depth = template.split('/').length - 1
        for (let i = 0; i < depth && parent !== schema.path; i++) {
          parent = getGitParentPath(parent)
        }
        const language =
          entry.i18n?.scheme === 'files' ? (entry.locale ?? undefined) : locale
        const collection = await source.collection({
          path: parent === schema.path ? undefined : parent,
          locale: language,
        })
        if (!collection.operations.create)
          throw new Error('Creating this content is disabled')
        const createHref = router.buildLocation({
          to: '/github/$owner/$repo/$branch/collection/$name/new',
          params: { owner, repo, branch, name },
          search: {
            parent: parent === schema.path ? undefined : parent,
            locale: language,
          },
        }).href
        if (origin !== router.state.location.href) return
        const href = await duplicateEntryDraft(
          entry,
          collection,
          { branch, name },
          put.run,
          createHref,
        )
        if (origin === router.state.location.href)
          await router.navigate({ to: href })
      } catch (error) {
        notifyError(error, failure)
      } finally {
        pending.current = false
      }
    },
    [owner, repo, branch, name, source, failure, locale, router, put.run],
  )
}
