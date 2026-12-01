import {
  Link,
  Outlet,
  createFileRoute,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { Button } from '#/components/ui/button'
import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import { Trans as UiTrans } from '@lingui/react/macro'
import { RepositoryNotFound } from '#/features/repository/repository-route-state'
import { RepositoryUnavailableError } from '#/features/repository/repository-unavailable-error'
import { canonicalRepositoryHref } from '#/lib/repository-identity'
import { pageTitle } from '#/lib/page-title'
import { useEffect, useMemo } from 'react'

import { RepositoryShell } from '#/components/repository-shell'
import { FailedOpNotices } from '#/features/repository/failed-op-notices'
import { RepositoryShellLoading } from '#/features/repository/repository-shell-loading'
import { trackRecentRepository } from '#/features/dashboard/recent-repositories'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { checkConfirmedProfile } from '#/features/account/require-profile'
import {
  RepositoryContext,
  repositoryData,
} from '#/features/repository/repository-context'
import {
  RepoOpenError,
  RepoProvider,
  refusalMessage,
  useRepoView,
  type Refusal,
} from '#/place'
import type { CurrentUser } from '#/lib/authentication'

export const Route = createFileRoute('/github/$owner/$repo/$branch')({
  beforeLoad: async ({ context, location }) => {
    const authentication = await context.session()
    checkConfirmedProfile(authentication, location.href)
    return { authentication }
  },
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryUnavailableError,
  pendingMs: 120,
  pendingComponent: RepositoryShellLoading,
  component: RepositoryBranch,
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
            msg({ message: 'Repository' }),
          ),
          params,
        ),
})

function RepositoryBranch() {
  const { owner, repo } = Route.useParams()
  return (
    <RepoProvider
      owner={owner}
      repo={repo}
      pending={<RepositoryShellLoading />}
      failed={(error) => (
        <RepositoryUnavailableError error={error} reset={() => {}} />
      )}
    >
      <RepositoryBranchShell />
    </RepoProvider>
  )
}

function RepositoryBranchShell() {
  const params = Route.useParams()
  const { authentication } = Route.useRouteContext()
  const user = authentication.user as CurrentUser
  const href = useRouterState({ select: (state) => state.location.href })
  const shell = useRepoView('shell', { branch: params.branch })
  const configuration = useRepoView('configuration', { branch: params.branch })
  const data = useMemo(
    () =>
      shell.status === 'ready' && configuration.status === 'ready'
        ? repositoryData(shell.value, configuration.value, params.branch)
        : undefined,
    [shell, configuration, params.branch],
  )
  useEffect(() => {
    if (!data?.branches.includes(data.branch)) return
    trackRecentRepository(user.id, {
      repoId: data.repoId,
      source: data.source,
      owner: data.owner,
      repo: data.repo,
      branch: data.branch,
    })
  }, [data, user.id])
  const refused =
    shell.status === 'refused'
      ? shell.refusal
      : configuration.status === 'refused'
        ? configuration.refusal
        : undefined
  if (refused || shell.status === 'ended' || configuration.status === 'ended')
    return (
      <RepositoryUnavailableError
        error={
          new RepoOpenError(
            refused as Refusal | undefined,
            refused ? refusalMessage(refused) : 'The repository closed',
          )
        }
        reset={() => {}}
      />
    )
  if (!data) return <RepositoryShellLoading />
  if (canonicalRepositoryHref(href, data) !== href)
    return <CanonicalRedirect href={canonicalRepositoryHref(href, data)} />
  if (shell.status === 'ready' && !shell.value.branch_exists) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4 md:p-6">
        <Empty className="max-w-xs p-0">
          <EmptyHeader>
            <EmptyTitle>
              <UiTrans>Branch not found</UiTrans>
            </EmptyTitle>
            <EmptyDescription>
              <UiTrans>This branch may have been removed or renamed.</UiTrans>
            </EmptyDescription>
          </EmptyHeader>
          <Button asChild size="sm" variant="outline">
            <Link
              to="/github/$owner/$repo"
              params={{ owner: params.owner, repo: params.repo }}
            >
              <UiTrans>Back to project</UiTrans>
            </Link>
          </Button>
        </Empty>
      </main>
    )
  }
  return (
    <RepositoryContext value={data}>
      <FailedOpNotices branch={data.branch} />
      <RepositoryShell data={data} isAdmin={authentication.isAdmin} user={user}>
        <Outlet />
      </RepositoryShell>
    </RepositoryContext>
  )
}

/** The URL names the repository in another case, or by an old name: show it as GitHub does. */
function CanonicalRedirect({ href }: { href: string }) {
  const router = useRouter()
  useEffect(() => {
    void router.navigate({ href, replace: true })
  }, [router, href])
  return <RepositoryShellLoading />
}
