import { accountTitle } from '#/features/account/account-messages'
import { DocumentTitle } from '#/i18n/document-title'
import { translateMessage } from '#/i18n/message'
import { UserSettings } from '#/features/settings/user-settings'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

import { requireConfirmedProfile } from '#/features/account/require-profile'

export const Route = createFileRoute('/settings')({
  loader: async ({ location }) => {
    await requireConfirmedProfile(location.href)
  },
  pendingMs: 100,
  pendingComponent: lazyRouteComponent(
    () => import('#/features/settings/user-settings-skeleton'),
    'UserSettingsSkeleton',
  ),
  component: () => (
    <>
      <DocumentTitle message={accountTitle} />
      <UserSettings />
    </>
  ),
  head: ({ matches }) =>
    pageTitle(translateMessage(matches[0].context.i18n, accountTitle)),
})
