import { isGitPathWithin } from '#/shared/git-path'
import type { UploadRename } from '#/lib/media-upload-name'
import type { schemaActions } from '#/lib/actions'

/** One row of a media folder; a row of a pending upload or folder has no `sha`. */
export interface MediaEntry {
  id: string
  type: 'dir' | 'file'
  name: string
  path: string
  sha: string | null
  size: number | null
  contentType: string | null
}

/** A media root as `.pages.yml` describes it, at the folder shown. */
export interface MediaLibrary {
  name: string
  label: string
  /** No label is configured and the root is `default`: the page says "Media". */
  defaultLabel: boolean
  path: string
  rootPath: string
  output: string | null
  extensions: string[]
  rename?: UploadRename
  actions: ReturnType<typeof schemaActions>
}

/** One page of a media folder (docs/DESIGN.md §5.4): `total` counts every row of the folder. */
export interface MediaDirectoryData {
  media: MediaLibrary
  entries: MediaEntry[]
  total: number
}
export type MediaView = 'grid' | 'list'

export function parentMediaPath(path: string, rootPath: string) {
  if (path === rootPath) return rootPath
  const parent = path.split('/').slice(0, -1).join('/')
  return isGitPathWithin(rootPath, parent) ? parent : rootPath
}

export function formatMediaSize(value: number | null) {
  if (value === null) return '—'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

export function isImageMedia(path: string) {
  return /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(path)
}
