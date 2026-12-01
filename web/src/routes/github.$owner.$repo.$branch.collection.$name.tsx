import { isContentLocaleCode } from '#/lib/i18n'
import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'
import {
  RepositoryNotFound,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { useMemo } from 'react'
import { useRepositoryResource } from '#/features/repository/repository-route-resource'
import { useRepository } from '#/features/repository/repository-context'
import { collectionSchema } from '#/features/collections/collection-data'
import { CollectionPage } from '#/features/collections/collection-page'
import { CollectionSkeleton } from '#/features/collections/collection-skeleton'
import { pageTitle } from '#/lib/page-title'

export interface CollectionSearch {
  path?: string
  locale?: string
}

export const Route = createFileRoute(
  '/github/$owner/$repo/$branch/collection/$name',
)({
  validateSearch: (search: Record<string, unknown>): CollectionSearch => ({
    locale: typeof search.locale === 'string' ? search.locale : undefined,
    path:
      typeof search.path === 'string' && search.path ? search.path : undefined,
  }),
  beforeLoad: ({ search }) => ({
    collectionLocale: isContentLocaleCode(search.locale)
      ? search.locale
      : undefined,
  }),
  pendingMs: 100,
  pendingMinMs: 0,
  pendingComponent: CollectionSkeleton,
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: CollectionRoute,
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
          `${params.name}${match.search.path ? ` / ${match.search.path}` : ''}`,
          params,
        ),
})

function CollectionRoute() {
  const params = Route.useParams()
  const search = Route.useSearch()
  const { collectionLocale } = Route.useRouteContext()
  const { configuration, entryOps } = useRepository()
  useRepositoryResource(params.name, 'collection')
  const collection = useMemo(
    () =>
      collectionSchema(
        configuration ?? {},
        params.name,
        search.path,
        collectionLocale,
        entryOps,
      ),
    [configuration, params.name, search.path, collectionLocale, entryOps],
  )
  if (!collection) throw notFound()
  return <CollectionPage collection={collection} />
}
