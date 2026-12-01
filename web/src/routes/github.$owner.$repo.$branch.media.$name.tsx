import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import { useRepositoryResource } from '#/features/repository/repository-route-resource'
import {
  RepositoryNotFound,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { useRepositoryCoordinates } from '#/hooks/use-repository-coordinates'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute } from '@tanstack/react-router'

import { MediaPage } from '#/features/media/media-page'
import { MediaPageSkeleton } from '#/features/media/media-skeleton'

export interface MediaSearch {
  path?: string
}

export const Route = createFileRoute(
  '/github/$owner/$repo/$branch/media/$name',
)({
  validateSearch: (search: Record<string, unknown>): MediaSearch => ({
    path:
      typeof search.path === 'string' && search.path ? search.path : undefined,
  }),
  pendingMs: 0,
  pendingComponent: MediaPageSkeleton,
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: MediaRoute,
  head: ({ params, match, matches }) => {
    const { i18n } = matches[0].context
    const label = params.name
    const implicit = params.name === 'default'
    return match.status === 'notFound' || match._notFound
      ? pageTitle(
          translateMessage(
            matches[0].context.i18n,
            msg({ message: 'Page not found' }),
          ),
          params,
        )
      : implicit
        ? pageTitle(
            translateMessage(
              i18n,
              match.search.path
                ? msg({ message: `Media | ${match.search.path}` })
                : msg({ message: 'Media' }),
            ),
            params,
          )
        : pageTitle(
            translateMessage(
              matches[0].context.i18n,
              msg({
                message: `Media | ${label}${match.search.path ? ` / ${match.search.path}` : ''}`,
              }),
            ),
            params,
          )
  },
})

function MediaRoute() {
  const params = Route.useParams()
  const coordinates = useRepositoryCoordinates(params)
  useRepositoryResource(params.name, 'media')
  const search = Route.useSearch()
  const navigate = Route.useNavigate()

  return (
    <MediaPage
      coordinates={coordinates}
      path={search.path}
      onPathChange={(path) => {
        void navigate({ search: path ? { path } : {} })
      }}
    />
  )
}
