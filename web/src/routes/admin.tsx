import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'
import { AdminPage } from '#/features/admin/admin-page'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'
import { requireConfirmedProfile } from '#/features/account/require-profile'

export interface AdminSearch {
  query?: string
  page?: number
  repoQuery?: string
  repoPage?: number
}

export const Route = createFileRoute('/admin')({
  validateSearch: (search: Record<string, unknown>): AdminSearch => ({
    repoQuery:
      typeof search.repoQuery === 'string' && search.repoQuery
        ? search.repoQuery
        : undefined,
    repoPage:
      typeof search.repoPage === 'number' &&
      Number.isInteger(search.repoPage) &&
      search.repoPage > 1
        ? search.repoPage
        : undefined,
    query:
      typeof search.query === 'string' && search.query
        ? search.query
        : undefined,
    page:
      typeof search.page === 'number' &&
      Number.isInteger(search.page) &&
      search.page > 1
        ? search.page
        : undefined,
  }),
  // The pages follow the `admin_*` views; a non-admin sees the Directory's refusal.
  loader: async ({ location }) => {
    await requireConfirmedProfile(location.href)
  },
  pendingMs: 100,
  pendingComponent: lazyRouteComponent(
    () => import('#/features/admin/admin-page'),
    'AdminSkeleton',
  ),
  component: AdminPage,
  head: ({ matches }) =>
    pageTitle(
      translateMessage(matches[0].context.i18n, msg({ message: 'Admin' })),
    ),
})
