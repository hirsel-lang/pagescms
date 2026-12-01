import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import {
  RepositoryNotFound,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute } from '@tanstack/react-router'
import { CachePage } from '#/features/admin/cache-page'
import { RepositoryAdminGate } from '#/features/admin/repository-admin-access'
import { CacheSkeleton } from '#/features/admin/cache-skeleton'

export const Route = createFileRoute('/github/$owner/$repo/$branch/cache')({
  pendingComponent: () => <CacheSkeleton />,
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: () => (
    <RepositoryAdminGate page="cache">
      <CachePage />
    </RepositoryAdminGate>
  ),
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
          translateMessage(matches[0].context.i18n, msg({ message: 'Cache' })),
          params,
        ),
})
