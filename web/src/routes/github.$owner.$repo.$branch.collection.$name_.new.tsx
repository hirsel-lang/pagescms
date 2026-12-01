import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import { useMemo } from 'react'
import { useRepositoryResource } from '#/features/repository/repository-route-resource'
import { useRepository } from '#/features/repository/repository-context'
import { collectionSchema } from '#/features/collections/collection-data'
import { configuredMediaSchemas } from '#/shared/configuration-content'
import {
  RepositoryNotFound,
  RepositoryAccessDenied,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { useRepositoryCoordinates } from '#/hooks/use-repository-coordinates'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute, notFound } from '@tanstack/react-router'

import { CollectionEntryCreator } from '#/components/collection-entry-creator'
import { ContentEntrySkeleton } from '#/components/content-entry-skeleton'

export interface NewEntrySearch {
  draft?: string
  locale?: string
  parent?: string
}

export const Route = createFileRoute(
  '/github/$owner/$repo/$branch/collection/$name_/new',
)({
  validateSearch: (search: Record<string, unknown>): NewEntrySearch => ({
    locale: typeof search.locale === 'string' ? search.locale : undefined,
    draft: typeof search.draft === 'string' ? search.draft : undefined,
    parent:
      typeof search.parent === 'string' && search.parent
        ? search.parent
        : undefined,
  }),
  pendingMs: 100,
  pendingComponent: ContentEntrySkeleton,
  pendingMinMs: 0,
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: NewCollectionRoute,
  head: ({ params, match, matches }) =>
    match.status === 'notFound' || match._notFound
      ? pageTitle(
          translateMessage(
            matches[0].context.i18n,
            msg({ message: 'Page not found' }),
          ),
          params,
        )
      : pageTitle(
          translateMessage(
            matches[0].context.i18n,
            msg({
              message: `New entry | ${params.name}${match.search.parent ? ` / ${match.search.parent}` : ''}`,
            }),
          ),
          params,
        ),
})

function NewCollectionRoute() {
  const params = useRepositoryCoordinates(Route.useParams())
  const search = Route.useSearch()
  const { configuration, entryOps } = useRepository()
  useRepositoryResource(params.name, 'collection')
  const collection = useMemo(
    () =>
      collectionSchema(
        configuration ?? {},
        params.name,
        search.parent,
        search.locale,
        entryOps,
      ),
    [configuration, params.name, search.parent, search.locale, entryOps],
  )
  const media = useMemo(
    () => configuredMediaSchemas(configuration ?? {}),
    [configuration],
  )
  if (!collection) throw notFound()
  if (!collection.operations.create) return <RepositoryAccessDenied />

  return (
    <CollectionEntryCreator
      key={`${params.owner}:${params.repo}:${params.branch}:${params.name}:${search.parent ?? ''}:${search.locale ?? ''}:${search.draft ?? 'new'}`}
      coordinates={params}
      initial={{ collection, media }}
      parent={search.parent}
    />
  )
}
