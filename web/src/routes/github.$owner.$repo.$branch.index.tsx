import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import {
  RepositoryNotFound,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { useRepositoryCoordinates } from '#/hooks/use-repository-coordinates'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute } from '@tanstack/react-router'
import { RepositoryOverview } from '#/features/repository/overview'
import { ConfigurationRequired } from '#/features/repository/configuration-required'
import { OverviewSkeleton } from '#/features/repository/overview-loading'
import { useRepository } from '#/features/repository/repository-context'

export const Route = createFileRoute('/github/$owner/$repo/$branch/')({
  pendingMs: 120,
  pendingComponent: OverviewSkeleton,
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: RepositoryHome,
  head: ({ params, matches, match }) =>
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
            msg({ message: 'Overview' }),
          ),
          params,
        ),
})

function RepositoryHome() {
  const coordinates = useRepositoryCoordinates(Route.useParams())
  const repository = useRepository()
  return repository.configuration ? (
    <RepositoryOverview coordinates={coordinates} />
  ) : (
    <ConfigurationRequired
      invalid={repository.configurationInvalid}
      coordinates={coordinates}
      canConfigure={repository.canViewGitHub && repository.canPush}
    />
  )
}
