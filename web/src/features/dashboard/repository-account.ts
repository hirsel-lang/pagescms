// The dashboard's account and repository rows, in the shape its components use, read from the
// Directory's `RepoAccount` and `RepoSummary` (place/directory-api.ts).
import type { Frozen } from '#/place'
import type { RepoAccount, RepoSummary } from '#/place/directory-api'

export interface RepositoryAccount {
  login: string
  type: 'user' | 'org'
  repositorySelection: 'all' | 'selected'
  installationId: number
  collaboratorOnly?: true
}

export interface RepositorySummary {
  id: string
  owner: string
  repo: string
  private: boolean
  defaultBranch: string | null
  updatedAt: string | null
}

export function repositoryAccountFrom(
  account: Frozen<RepoAccount>,
): RepositoryAccount {
  return {
    login: account.login,
    type: account.kind.tag === 'Organization' ? 'org' : 'user',
    repositorySelection: account.selection.tag === 'All' ? 'all' : 'selected',
    installationId: Number(account.installation_id),
    ...(account.collaborator_only ? { collaboratorOnly: true as const } : {}),
  }
}

/** The Directory's record for an account the dashboard shows (`repos.search` argument). */
export function repoAccountOf(account: RepositoryAccount): RepoAccount {
  return {
    login: account.login,
    kind: { tag: account.type === 'org' ? 'Organization' : 'Person' },
    selection: {
      tag: account.repositorySelection === 'all' ? 'All' : 'Selected',
    },
    installation_id: BigInt(account.installationId),
    collaborator_only: account.collaboratorOnly === true,
  }
}

export function repositorySummaryFrom(
  repository: Frozen<RepoSummary>,
): RepositorySummary {
  return {
    id: String(repository.id.id),
    owner: repository.owner,
    repo: repository.name,
    private: repository.private,
    defaultBranch:
      repository.default_branch.tag === 'Some'
        ? repository.default_branch.value
        : null,
    updatedAt:
      repository.updated_ms.tag === 'Some'
        ? new Date(Number(repository.updated_ms.value)).toISOString()
        : null,
  }
}

/** One account row's identity: an owner reached by another installation or access is another row. */
export function accountKey(account: RepositoryAccount) {
  const access = account.collaboratorOnly
    ? 'collaborator'
    : account.repositorySelection
  return `${account.login.toLowerCase()}:${account.installationId}:${access}`
}
