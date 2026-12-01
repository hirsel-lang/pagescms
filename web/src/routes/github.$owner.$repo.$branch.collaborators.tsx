import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import {
  RepositoryNotFound,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute } from '@tanstack/react-router'
import { CollaboratorsPage } from '#/features/admin/collaborators-page'
import { RepositoryAdminGate } from '#/features/admin/repository-admin-access'

export const Route = createFileRoute(
  '/github/$owner/$repo/$branch/collaborators',
)({
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: () => (
    <RepositoryAdminGate page="collaborators">
      <CollaboratorsPage />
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
          translateMessage(
            matches[0].context.i18n,
            msg({ message: 'Collaborators' }),
          ),
          params,
        ),
})
