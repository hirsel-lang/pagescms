// The repository a branch route shows (docs/DESIGN.md §5.3): the layout reads the Repo's
// `shell` and `configuration` views once and every page under it reads this context. The
// configuration object is `.pages.yml` parsed and normalized in the browser (D6) and filtered
// to the resources the shell's navigation names, which is the kernel's policy decision.
import { createContext, useContext } from 'react'
import { normalizeConfiguration } from '#/shared/configuration'
import { parseConfigurationSource } from '#/shared/configuration-source'
import {
  filterConfigurationForDiscovery,
  type AccessDiscoveryDecision,
} from '#/shared/configuration-discovery'
import {
  some,
  type ConfigurationView,
  type EntryOps,
  type Frozen,
  type NavNode,
  type Parts,
  type Shell,
} from '#/place'

export interface RepositoryData {
  repoId: string
  source: 'user' | 'installation'
  owner: string
  repo: string
  branch: string
  defaultBranch: string
  branches: readonly string[]
  /** Normalized and filtered `.pages.yml`; `null` when there is none or it does not parse. */
  configuration: Record<string, unknown> | null
  /** The text of `.pages.yml` as the mirror holds it, and its blob. */
  configurationSource: { text: string; sha: string | undefined }
  configurationInvalid: boolean
  discovery: AccessDiscoveryDecision
  runnableActions: readonly string[]
  canManage: boolean
  canPush: boolean
  /** Their role may put a file over an existing media file (§3.7 "Roles"). */
  canReplaceMedia: boolean
  /** The entry operations their role allows (§3.7 "Roles"); a collection narrows them further. */
  entryOps: Frozen<EntryOps>
  /** Only a caller on their own GitHub account sees GitHub links and history. */
  canViewGitHub: boolean
}

const decoder = new TextDecoder()

/** The text of `file_parts` / `draft_parts` rows, in order. */
export function partsText(parts: Frozen<Parts>): string {
  if (parts.length === 1) return decoder.decode(parts[0])
  const size = parts.reduce((total, part) => total + part.length, 0)
  const joined = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    joined.set(part, at)
    at += part.length
  }
  return decoder.decode(joined)
}

function visibleResources(nodes: readonly Frozen<NavNode>[]) {
  return nodes.flatMap(
    (node): { type: 'collection' | 'media'; name: string }[] =>
      node.kind.tag === 'Group'
        ? visibleResources(node.items)
        : [
            {
              type: node.kind.tag === 'Media' ? 'media' : 'collection',
              name: node.name,
            },
          ],
  )
}

export function repositoryData(
  shell: Frozen<Shell>,
  configuration: Frozen<ConfigurationView>,
  branch: string,
): RepositoryData {
  const discovery: AccessDiscoveryDecision = {
    visibility: 'filtered',
    resources: [
      ...visibleResources(shell.navigation.content),
      ...visibleResources(shell.navigation.media),
      ...shell.permissions.runnable.map((name) => ({
        type: 'action' as const,
        name,
      })),
    ],
  }
  const text = partsText(configuration.text)
  let object: Record<string, unknown> | null = null
  let invalid = shell.config_errors.length > 0
  if (some(shell.config_sha) && !invalid) {
    try {
      object = filterConfigurationForDiscovery(
        normalizeConfiguration(parseConfigurationSource(text).configuration),
        discovery,
      )
    } catch {
      invalid = true
    }
  }
  const user = shell.source.tag === 'User'
  return {
    repoId: String(shell.repo_id.id),
    source: user ? 'user' : 'installation',
    owner: shell.owner,
    repo: shell.name,
    branch,
    defaultBranch: shell.default_branch,
    branches: shell.branches,
    configuration: object,
    configurationSource: { text, sha: some(configuration.sha)?.hex },
    configurationInvalid: invalid,
    discovery,
    runnableActions: shell.permissions.runnable,
    canManage: shell.permissions.manage,
    canPush: shell.permissions.push,
    canReplaceMedia: shell.permissions.media.replace,
    entryOps: shell.permissions.entry,
    canViewGitHub: user,
  }
}

export const RepositoryContext = createContext<RepositoryData | null>(null)

/** The repository of the current branch route. */
export function useRepository(): RepositoryData {
  const data = useContext(RepositoryContext)
  if (!data)
    throw new Error(
      'useRepository needs the /github/$owner/$repo/$branch layout above it',
    )
  return data
}
