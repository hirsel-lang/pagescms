import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { requireConfirmedProfile } from '#/features/account/require-profile'
import { RepositoryUnavailableError } from '#/features/repository/repository-unavailable-error'
import {
  RepoOpenError,
  RepoProvider,
  refusalMessage,
  useRepoView,
  type Refusal,
} from '#/place'

export const Route = createFileRoute('/github/$owner/$repo/')({
  beforeLoad: ({ location }) => requireConfirmedProfile(location.href),
  pendingMs: 120,
  pendingComponent: RepositoryLoading,
  component: RepositoryRoot,
  errorComponent: RepositoryUnavailableError,
  head: ({ params, matches }) =>
    pageTitle(
      translateMessage(matches[0].context.i18n, msg({ message: 'Repository' })),
      params,
    ),
})

function RepositoryRoot() {
  const { owner, repo } = Route.useParams()
  return (
    <RepoProvider
      owner={owner}
      repo={repo}
      pending={<RepositoryLoading />}
      failed={(error) => (
        <RepositoryUnavailableError error={error} reset={() => {}} />
      )}
    >
      <DefaultBranch />
    </RepoProvider>
  )
}

/** Opens the repository's default branch; a repository without one is empty. */
function DefaultBranch() {
  const navigate = useNavigate()
  const shell = useRepoView('shell', { branch: '' })
  const target =
    shell.status === 'ready' && shell.value.default_branch
      ? `/github/${encodeURIComponent(shell.value.owner)}/${encodeURIComponent(shell.value.name)}/${encodeURIComponent(shell.value.default_branch)}`
      : undefined
  useEffect(() => {
    if (target) void navigate({ href: target, replace: true })
  }, [navigate, target])
  if (shell.status === 'refused' || shell.status === 'ended')
    return (
      <RepositoryUnavailableError
        error={
          new RepoOpenError(
            shell.status === 'refused' ? (shell.refusal as Refusal) : undefined,
            shell.status === 'refused'
              ? refusalMessage(shell.refusal)
              : 'The repository closed',
          )
        }
        reset={() => {}}
      />
    )
  if (shell.status === 'pending' || target) return <RepositoryLoading />
  return <EmptyRepository />
}

function EmptyRepository() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4 md:p-6">
      <Empty className="max-w-xs p-0">
        <EmptyHeader>
          <EmptyTitle>
            <UiTrans>Empty repository</UiTrans>
          </EmptyTitle>
          <EmptyDescription>
            <UiTrans>
              Create a branch and add a .pages.yml file to configure this
              repository.
            </UiTrans>
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </main>
  )
}

function RepositoryLoading() {
  const { t: _t } = useUiMessages()

  return (
    <main
      className="min-h-screen animate-pulse bg-muted/30"
      aria-label={_t({ message: 'Loading repository' })}
    />
  )
}
