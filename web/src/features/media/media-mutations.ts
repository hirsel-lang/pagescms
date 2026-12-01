// Media folder, rename, move and delete as Repo calls (docs/DESIGN.md §5.4): each is an outbox
// op like a content write. The shown folder's `media` view is patched optimistically and the
// Place's reply reconciles it; the view re-runs when the op reaches the mirror.
import { useLingui as useUiMessages } from '@lingui/react/macro'
import { useRepository } from '#/features/repository/repository-context'
import { useRepoOperation } from '#/features/repository/use-repo-operation'
import { MEDIA_COPY_CONFLICT } from '#/shared/media-error'
import type { Frozen, MediaItem, MediaPage, Projection } from '#/place'
import type { MediaFolderView } from './media-data'
import type { MediaEntry } from './media-model'

export function mediaParent(path: string) {
  return path.split('/').slice(0, -1).join('/')
}

export function isCopyConflict(error: unknown) {
  return error instanceof Error && error.message === MEDIA_COPY_CONFLICT
}

function patch(
  view: MediaFolderView,
  change: (items: readonly Frozen<MediaItem>[]) => Frozen<MediaItem>[],
) {
  if (view.status !== 'ready') return undefined
  return (projection: Projection) => {
    const items = change(view.value.items)
    projection.value(view.subscription, {
      tag: 'Ok',
      value: {
        items,
        total:
          view.value.total + BigInt(items.length - view.value.items.length),
      } as MediaPage,
    })
  }
}

/** The calls that change the media root `name`, patching `view` while they run. */
export function useMediaOperations(name: string, view: MediaFolderView) {
  const { t: _t } = useUiMessages()
  const { branch } = useRepository()
  const folderCall = useRepoOperation('media.folder')
  const renameCall = useRepoOperation('media.rename')
  const moveCall = useRepoOperation('media.move')
  const deleteCall = useRepoOperation('media.delete')
  const based = (entry: MediaEntry) => ({
    path: entry.path,
    sha: { hex: entry.sha! },
  })
  return {
    busy:
      folderCall.busy || renameCall.busy || moveCall.busy || deleteCall.busy,
    createFolder: (path: string) =>
      folderCall.run(
        { branch, media: name, path },
        {
          optimistic: patch(view, (items) => [
            {
              path,
              sha: { hex: '' },
              size: 0n,
              kind: { tag: 'Dir' },
            },
            ...items,
          ]),
          failureMessage: _t({ message: 'Could not create the folder.' }),
          successMessage: _t({ message: 'Folder created' }),
        },
      ),
    rename: (entry: MediaEntry, newPath: string) =>
      renameCall.run(
        { branch, media: name, file: based(entry), new_path: newPath },
        {
          optimistic: patch(view, (items) =>
            items.map((item) =>
              item.path === entry.path ? { ...item, path: newPath } : item,
            ),
          ),
          failureMessage: _t({ message: 'Could not rename the file.' }),
          successMessage: _t({ message: 'File renamed' }),
          handled: isCopyConflict,
        },
      ),
    move: (entry: MediaEntry, newPath: string) =>
      moveCall.run(
        { branch, media: name, file: based(entry), new_path: newPath },
        {
          optimistic: patch(view, (items) =>
            items.filter((item) => item.path !== entry.path),
          ),
          failureMessage: _t({ message: 'Could not move the file.' }),
          successMessage: _t({ message: 'File moved' }),
          handled: isCopyConflict,
        },
      ),
    remove: (entry: MediaEntry) =>
      deleteCall.run(
        { branch, media: name, file: based(entry) },
        {
          optimistic: patch(view, (items) =>
            items.filter((item) => item.path !== entry.path),
          ),
          failureMessage: _t({ message: 'Could not delete the file.' }),
          successMessage: _t({ message: 'File deleted' }),
        },
      ),
  }
}
