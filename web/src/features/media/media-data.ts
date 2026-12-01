// A media folder as the browser shows it (docs/DESIGN.md §5.4): the root's presentation from the
// configuration the layout holds and one page of the Repo's `media` view. The view lists every
// mirrored row; as upstream did, files outside the root's `extensions` are not shown.
import { useMemo } from 'react'
import { useRepository } from '#/features/repository/repository-context'
import { findMediaSchema } from '#/shared/configuration-content'
import { parseUploadRename } from '#/lib/media-upload-name'
import { schemaActions } from '#/lib/actions'
import { useRepoView, type Frozen, type MediaItem } from '#/place'
import type {
  MediaDirectoryData,
  MediaEntry,
  MediaLibrary,
} from './media-model'

export const MEDIA_PAGE_SIZE = 100

function library(
  configuration: Record<string, unknown> | null,
  name: string,
  path: string,
): MediaLibrary {
  const schema = configuration
    ? findMediaSchema(configuration, name)
    : undefined
  const label =
    typeof schema?.label === 'string' && schema.label ? schema.label : undefined
  let rename: MediaLibrary['rename']
  try {
    rename = parseUploadRename(schema?.rename)
  } catch {
    rename = undefined
  }
  return {
    name,
    label: label ?? (name === 'default' ? 'Media' : name),
    defaultLabel: !label && name === 'default',
    path,
    rootPath: schema?.input ?? '',
    output: typeof schema?.output === 'string' ? schema.output : null,
    extensions: Array.isArray(schema?.extensions)
      ? schema.extensions.filter(
          (value): value is string => typeof value === 'string',
        )
      : [],
    ...(rename === undefined ? {} : { rename }),
    actions: schemaActions(schema ?? {}),
  }
}

export function mediaEntry(item: Frozen<MediaItem>): MediaEntry {
  const dir = item.kind.tag === 'Dir'
  return {
    id: item.path,
    type: dir ? 'dir' : 'file',
    name: item.path.slice(item.path.lastIndexOf('/') + 1),
    path: item.path,
    sha: dir ? null : item.sha.hex,
    size: dir ? null : Number(item.size),
    contentType: null,
  }
}

function allowed(entry: MediaEntry, extensions: string[]) {
  if (entry.type === 'dir' || !extensions.length) return true
  const extension = entry.name.split('.').at(-1)?.toLowerCase() ?? ''
  return extensions.some((value) => value.toLowerCase() === extension)
}

/**
 * The page `page` of `folder` (the root when empty) of the media root `name`, of the rows whose
 * name contains `search`: folders first, then files, by name, as the Repo's `media.list` orders.
 */
export function useMediaDirectory(
  name: string,
  folder: string,
  page: number,
  search = '',
) {
  const { branch, configuration } = useRepository()
  const view = useRepoView('media.list', {
    branch,
    name,
    folder,
    search,
    sort: '',
    dir: { tag: 'Asc' },
    page,
    size: MEDIA_PAGE_SIZE,
  })
  const value = view.status === 'ready' ? view.value : undefined
  const data = useMemo((): MediaDirectoryData | undefined => {
    if (!value) return
    const media = library(configuration, name, folder)
    if (!folder) media.path = media.rootPath
    return {
      media,
      entries: value.items
        .map(mediaEntry)
        .filter((entry) => allowed(entry, media.extensions)),
      total: Number(value.total),
    }
  }, [value, configuration, name, folder])
  return { view, data }
}

export type MediaFolderView = ReturnType<typeof useMediaDirectory>['view']
