import { useEffect } from 'react'
import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute } from '@tanstack/react-router'

import { RepositoryDashboard } from '#/features/dashboard/repository-dashboard'
import { repositoryAccountFrom } from '#/features/dashboard/repository-account'
import { RepositoryDashboardSkeleton } from '#/features/dashboard/repository-loading'
import { SignInPage } from '#/features/account/sign-in-page'
import { checkConfirmedProfile } from '#/features/account/require-profile'
import { useAuthentication } from '#/features/account/directory-session'
import { readSession } from '#/place/session'
import { refusalMessage, useDirectoryView } from '#/place'

export const Route = createFileRoute('/')({
  loader: async () => {
    const auth = await readSession()
    if (!auth.user) return { methods: auth.methods }
    checkConfirmedProfile(auth, '/')
    return { methods: null, userId: auth.user.id }
  },
  pendingMs: 120,
  pendingComponent: RepositoryDashboardSkeleton,
  component: Home,
  head: ({ matches }) =>
    pageTitle(
      translateMessage(
        matches[0].context.i18n,
        matches.at(-1)?.loaderData?.methods
          ? msg({ message: 'Sign in' })
          : msg({ message: 'Projects' }),
      ),
    ),
})

function Home() {
  const { methods, userId } = Route.useLoaderData()
  if (methods) return <SignInPage callbackUrl="/" email="" methods={methods} />
  return userId ? <Dashboard userId={userId} /> : null
}

function Dashboard({ userId }: { userId: string }) {
  const auth = useAuthentication()
  const dashboard = useDirectoryView('dashboard', undefined)
  const accountChanged = Boolean(auth.user && auth.user.id !== userId)
  useEffect(() => {
    if (accountChanged) window.location.reload()
  }, [accountChanged])
  if (dashboard.status === 'refused')
    throw new Error(refusalMessage(dashboard.refusal))
  if (dashboard.status !== 'ready' || !auth.user || auth.user.id !== userId)
    return <RepositoryDashboard pendingUserId={userId} />
  return (
    <RepositoryDashboard
      accounts={dashboard.value.accounts.map(repositoryAccountFrom)}
      githubAppInstallAvailable={dashboard.value.app_install_available}
      githubConnected={dashboard.value.github_connected}
      isAdmin={auth.isAdmin}
      user={auth.user}
    />
  )
}
