import { Navigate } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import {
  isConfigurationEditingEnabled,
  isCacheManagementEnabled,
} from '#/shared/configuration-settings'
import {
  useRepository,
  type RepositoryData,
} from '#/features/repository/repository-context'

export type RepositoryAdminPage =
  'configuration' | 'collaborators' | 'cache' | 'actions'

export function repositoryAdminAllowed(
  repository: RepositoryData,
  page: RepositoryAdminPage,
) {
  const { discovery } = repository
  return (
    repository.canViewGitHub &&
    (page === 'configuration'
      ? isConfigurationEditingEnabled(repository.configuration ?? {})
      : page === 'cache'
        ? repository.canPush &&
          isCacheManagementEnabled(repository.configuration ?? undefined)
        : page === 'actions'
          ? discovery.visibility === 'all' ||
            (discovery.visibility === 'filtered' &&
              discovery.resources.some(
                (resource) => resource.type === 'action',
              ))
          : true)
  )
}

/** An admin page the caller may not open sends them to the branch overview. */
export function RepositoryAdminGate({
  page,
  children,
}: {
  page: RepositoryAdminPage
  children: ReactNode
}) {
  const repository = useRepository()
  if (!repositoryAdminAllowed(repository, page))
    return (
      <Navigate
        to="/github/$owner/$repo/$branch"
        params={{
          owner: repository.owner,
          repo: repository.repo,
          branch: repository.branch,
        }}
        replace
      />
    )
  return children
}
