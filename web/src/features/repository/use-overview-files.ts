// The overview's "Recently visited" and "Drafts" lists: the Repo's `overview` view, the caller's
// drafts from `drafts.by_user_recent` and visits (§5.5). Both follow the stored rows live.
import { some, useRepoView, type EntryId, type OverviewItem } from '#/place'
import type { OverviewEntry } from './overview-entry'

function segments(path: string) {
  return path.split('/').map(encodeURIComponent).join('/')
}

function overviewEntry(
  item: OverviewItem,
  coordinates: { owner: string; repo: string; branch: string },
): OverviewEntry {
  const { owner, repo, branch } = coordinates
  const root = `/github/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}`
  const id: EntryId = item.entry_id
  const common = {
    key: JSON.stringify(id),
    title: some(item.title) ?? '',
    updatedAt: Number(item.updated_ms),
  }
  switch (id.tag) {
    case 'Entry': {
      const [name, path] = id.values
      return {
        ...common,
        target: { name, path },
        href: `${root}/collection/${encodeURIComponent(name)}/entry/${segments(path)}`,
      }
    }
    case 'File':
      return {
        ...common,
        target: { name: id.value },
        href: `${root}/file/${encodeURIComponent(id.value)}`,
      }
    case 'New': {
      const [name, draft] = id.values
      return {
        ...common,
        target: { name },
        href: `${root}/collection/${encodeURIComponent(name)}/new?draft=${encodeURIComponent(draft)}`,
      }
    }
    case 'Config':
      return {
        ...common,
        target: {
          name: 'Configuration',
          path: '.pages.yml',
          kind: 'configuration',
        },
        href: `${root}/configuration`,
      }
  }
}

export function useOverviewFiles(coordinates: {
  owner: string
  repo: string
  branch: string
}) {
  const view = useRepoView('overview', { branch: coordinates.branch })
  if (view.status !== 'ready')
    return {
      status: view.status,
      drafts: [] as OverviewEntry[],
      visits: [] as OverviewEntry[],
    }
  return {
    status: view.status,
    drafts: view.value.drafts.map((item) =>
      overviewEntry(item as OverviewItem, coordinates),
    ),
    visits: view.value.visits.map((item) =>
      overviewEntry(item as OverviewItem, coordinates),
    ),
  }
}
