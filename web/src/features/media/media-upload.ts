// Media upload (docs/DESIGN.md §5.4, D7): each file is one `PUT /api/media/:repo_id/:branch/*`
// with the raw body, `If-Match: <sha>` when it replaces a file. The Directory authorizes it,
// applies the root's extension, rename and path policy, commits it and answers the final path
// and blob. Upload is not an outbox op; the `media` view shows the file once the mirror has it,
// and until then each file is a pending upload job of its media root (media-jobs.ts).
import { useCallback } from 'react'
import { browserTranslator } from '#/i18n/errors'
import { userFacingError } from '#/lib/access-denial'
import { toast, notifyError } from '#/lib/notifications'
import { MediaUploadConflict } from '#/shared/media-error'
import { useRepository } from '#/features/repository/repository-context'
import {
  endMediaJobs,
  mediaScope,
  startMediaJobs,
  type MediaJob,
} from './media-jobs'
import { uploadInOrder } from './upload-conflicts'
import type {
  ConflictChoice,
  ConflictPrompt,
  UploadDirectory,
  UploadTarget,
} from './upload-conflicts'
import type { UploadRename } from '#/lib/media-upload-name'

/** The Directory's limit on one upload's body (§5.4). */
export const MEDIA_UPLOAD_LIMIT = 20_000_000

export function validateMediaUpload(
  file: Pick<File, 'name' | 'size'>,
  extensions?: string[],
) {
  if (file.size > MEDIA_UPLOAD_LIMIT)
    throw new Error(`${file.name} exceeds the 20 MB limit`)

  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  const allowed = extensions?.map((value) => value.toLowerCase())
  if (allowed && !allowed.includes(extension))
    throw new Error(`${file.name} uses a disallowed file extension`)
}

export interface MediaUploaded {
  path: string
  version: string
}

function encodePath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/')
}

async function failureMessage(response: Response) {
  try {
    const body = (await response.json()) as { message?: unknown }
    if (typeof body.message === 'string' && body.message) return body.message
  } catch {
    // The status line is the message.
  }
  return `Upload failed with status ${response.status}`
}

/** One file to `directory/target.filename` in the media root `name`. */
async function putMedia(
  route: { repoId: string; branch: string; name: string },
  directory: string,
  file: File,
  target: UploadTarget,
): Promise<MediaUploaded> {
  const path = directory ? `${directory}/${target.filename}` : target.filename
  const query = new URLSearchParams({
    name: route.name,
    key: target.idempotencyKey,
  })
  // The field's own rename policy overrides the root's; `false` keeps a name already numbered.
  if (target.rename !== undefined)
    query.set(
      'rename',
      target.rename === false
        ? 'keep'
        : target.rename === 'random'
          ? 'random'
          : 'safe',
    )
  const response = await fetch(
    `/api/media/${encodeURIComponent(route.repoId)}/${encodeURIComponent(route.branch)}/${encodePath(path)}?${query}`,
    {
      method: 'PUT',
      credentials: 'same-origin',
      body: file,
      headers: {
        'content-type': file.type || 'application/octet-stream',
        ...(target.expectedVersion
          ? { 'if-match': `"${target.expectedVersion}"` }
          : {}),
      },
    },
  )
  if (response.status === 409 || response.status === 412) {
    const body = (await response.json().catch(() => ({}))) as {
      path?: unknown
      sha?: unknown
    }
    throw new MediaUploadConflict(
      typeof body.path === 'string' ? body.path : path,
      typeof body.sha === 'string' ? body.sha : null,
    )
  }
  if (!response.ok) throw new Error(await failureMessage(response))
  const body = (await response.json()) as { path: string; sha: string }
  return { path: body.path, version: body.sha }
}

export class MediaUploadError extends Error {
  constructor(
    message: string,
    readonly paths: string[],
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'MediaUploadError'
  }
}

export interface MediaUploadInput {
  notificationId?: string
  extensions?: string[]
  files: FileList | File[]
  limit?: number
  /** The repository folder the files go to. */
  path: string
  rename?: UploadRename
  directory?: UploadDirectory
  resolveConflict?: (prompt: ConflictPrompt) => Promise<ConflictChoice>
  isActive?: () => boolean
  onSkipped?: (index: number) => void
  onFailed?: (file: File, index: number, reason: string) => void
  onUploaded?: (result: MediaUploaded, file: File, index: number) => void
}

/**
 * Uploads into the media root `name` of the current branch; answers the uploaded paths. Without
 * the folder's listing, the Directory's conflict answers are what the conflict dialog knows.
 */
export function useMediaUpload(name: string) {
  const { repoId, branch, canReplaceMedia } = useRepository()
  return useCallback(
    (input: MediaUploadInput) =>
      uploadMediaFiles({ repoId, branch, name }, canReplaceMedia, input),
    [repoId, branch, name, canReplaceMedia],
  )
}

async function uploadMediaFiles(
  route: { repoId: string; branch: string; name: string },
  replace: boolean,
  {
    notificationId,
    extensions,
    files,
    limit,
    path,
    rename,
    directory,
    onSkipped,
    onFailed,
    resolveConflict,
    onUploaded,
    isActive = () => true,
  }: MediaUploadInput,
) {
  const values = Array.from(files).slice(0, limit)
  const paths: string[] = []
  const failures: { description: string; cause: unknown }[] = []

  if (!values.length) return paths
  const jobs = values.map((file): MediaJob => ({
    id: crypto.randomUUID(),
    kind: 'upload',
    directory: path,
    file,
  }))
  startMediaJobs(mediaScope(route.repoId, route.branch, route.name), jobs)
  const settle = (index: number) => endMediaJobs([jobs[index].id])
  const notification = isActive()
    ? toast.loading(
        `Uploading 1 of ${values.length} files…`,
        ...(notificationId ? [{ id: notificationId }] : []),
      )
    : undefined
  const checkActive = () => {
    if (!isActive()) throw new Error('Upload stopped.')
  }
  const dismiss = () => {
    if (notification !== undefined) toast.dismiss(notification)
  }
  try {
    await uploadInOrder(values, {
      directory,
      skipped(index) {
        settle(index)
        onSkipped?.(index)
      },
      failed(file, index, cause) {
        settle(index)
        const reason = userFacingError(
          cause,
          'Could not upload media.',
          browserTranslator(),
        )
        failures.push({
          description: reason.includes(file.name)
            ? reason
            : `${file.name} — ${reason}`,
          cause,
        })
        try {
          onFailed?.(file, index, reason)
        } catch (error) {
          console.warn(
            'Could not update the failed upload in the local view',
            error,
          )
        }
      },
      rename,
      resolveConflict,
      checkActive,
      loadDirectory: async () => ({
        entries: [],
        media: { capabilities: { replace } },
      }),
      start(file, index) {
        toast.loading(`Uploading ${index + 1} of ${values.length} files…`, {
          id: notification,
        })
        validateMediaUpload(file, extensions)
      },
      write: (file, target) => putMedia(route, path, file, target),
      uploaded(result, file, index) {
        settle(index)
        paths.push(result.path)
        try {
          if (isActive()) onUploaded?.(result, file, index)
        } catch (error) {
          console.warn('Upload confirmed but local update failed', error)
        }
      },
    })

    if (failures.length)
      throw new MediaUploadError(
        failures.map((failure) => failure.description).join('\n'),
        paths,
        { cause: failures.length === 1 ? failures[0].cause : undefined },
      )
    if (paths.length && isActive())
      toast.success(
        `${paths.length} ${paths.length === 1 ? 'file uploaded' : 'files uploaded'}`,
        { id: notification },
      )
    else dismiss()
    return paths
  } catch (cause) {
    const detail =
      cause instanceof MediaUploadError
        ? cause.message
        : userFacingError(cause, 'Could not upload media.')
    if (isActive())
      notifyError(
        cause instanceof MediaUploadError ? (cause.cause ?? cause) : cause,
        'Could not upload media.',
        {
          title: `${paths.length} of ${values.length} files uploaded`,
          id: notification,
          description: detail,
          classNames: {
            description: 'max-h-48 overflow-auto whitespace-pre-line',
          },
        },
      )
    else dismiss()
    throw cause instanceof MediaUploadError
      ? cause
      : new MediaUploadError(detail, paths)
  } finally {
    endMediaJobs(jobs.map((job) => job.id))
  }
}
