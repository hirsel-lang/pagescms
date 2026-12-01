// Media folder, rename, move and delete as Repo calls (docs/DESIGN.md §5.4): each is an outbox
// op like a content write. While one runs it is a pending job of its media root
// (media-jobs.ts), so every browser of that root shows its row as pending; the view re-runs
// with the result when the op reaches the mirror.
import { useLingui as useUiMessages } from '@lingui/react/macro'
import { useRepository } from '#/features/repository/repository-context'
import { useRepoOperation } from '#/features/repository/use-repo-operation'
import { MEDIA_COPY_CONFLICT } from '#/shared/media-error'
import { mediaScope, trackMediaJob } from './media-jobs'
import type { MediaEntry } from './media-model'

export function mediaParent(path: string) {
  return path.split('/').slice(0, -1).join('/')
}

export function isCopyConflict(error: unknown) {
  return error instanceof Error && error.message === MEDIA_COPY_CONFLICT
}

/** The calls that change the media root `name`, each a pending job while it runs. */
export function useMediaOperations(name: string) {
  const { t: _t } = useUiMessages()
  const { repoId, branch } = useRepository()
  const scope = mediaScope(repoId, branch, name)
  const job = () => crypto.randomUUID() as string
  const folderCall = useRepoOperation('media.folder')
  const renameCall = useRepoOperation('media.rename')
  const moveCall = useRepoOperation('media.move')
  const deleteCall = useRepoOperation('media.delete')
  const based = (entry: MediaEntry) => ({
    path: entry.path,
    sha: { hex: entry.sha! },
  })
  return {
    createFolder: (path: string) =>
      trackMediaJob(
        scope,
        { id: job(), kind: 'folder', directory: mediaParent(path), path },
        () =>
          folderCall.run(
            { branch, media: name, path },
            {
              failureMessage: _t({ message: 'Could not create the folder.' }),
              successMessage: _t({ message: 'Folder created' }),
            },
          ),
      ),
    rename: (entry: MediaEntry, newPath: string) =>
      trackMediaJob(
        scope,
        { id: job(), kind: 'rename', path: entry.path },
        () =>
          renameCall.run(
            { branch, media: name, file: based(entry), new_path: newPath },
            {
              failureMessage: _t({ message: 'Could not rename the file.' }),
              successMessage: _t({ message: 'File renamed' }),
              handled: isCopyConflict,
            },
          ),
      ),
    move: (entry: MediaEntry, newPath: string) =>
      trackMediaJob(scope, { id: job(), kind: 'move', path: entry.path }, () =>
        moveCall.run(
          { branch, media: name, file: based(entry), new_path: newPath },
          {
            failureMessage: _t({ message: 'Could not move the file.' }),
            successMessage: _t({ message: 'File moved' }),
            handled: isCopyConflict,
          },
        ),
      ),
    remove: (entry: MediaEntry) =>
      trackMediaJob(
        scope,
        { id: job(), kind: 'delete', path: entry.path },
        () =>
          deleteCall.run(
            { branch, media: name, file: based(entry) },
            {
              failureMessage: _t({ message: 'Could not delete the file.' }),
              successMessage: _t({ message: 'File deleted' }),
            },
          ),
      ),
  }
}
