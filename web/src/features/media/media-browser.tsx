import { useUploadConflictDialog } from '#/features/media/upload-conflict-dialog'
import {
  useLingui as useUiMessages,
  Trans as UiTrans,
} from '@lingui/react/macro'

import { LoadError } from '#/components/operation-error'
import { accessDenialFrom, userFacingError } from '#/lib/access-denial'
import { HugeiconsIcon } from '@hugeicons/react'
import { Spinner } from '#/components/ui/spinner'
import { Field, FieldLabel } from '#/components/ui/field'
import { notifyError } from '#/lib/notifications'
import { MEDIA_COPY_CONFLICT } from '#/shared/media-error'
import { RepoOpenError, refusalMessage, type Refusal } from '#/place'
import {
  isCopyConflict,
  mediaParent,
  useMediaOperations,
} from './media-mutations'
import { mediaScope, useMediaJobs } from './media-jobs'
import { MEDIA_PAGE_SIZE, useMediaDirectory } from './media-data'
import { readMediaView, saveMediaView } from './media-view'
import {
  startTransition,
  useCallback,
  useEffect,
  useId,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react'
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import ArrowUp from '@hugeicons/core-free-icons/ArrowUp02Icon'
import FolderPlus from '@hugeicons/core-free-icons/FolderPlusIcon'
import Grid2X2 from '@hugeicons/core-free-icons/Grid2x2Icon'
import List from '@hugeicons/core-free-icons/ListIcon'
import { SearchInput } from '#/components/search-input'
import Upload from '@hugeicons/core-free-icons/Upload01Icon'

import { RepositoryActionButtons } from '#/components/repository-action-buttons'
import { RepositoryPageHeader } from '#/components/repository-page-header'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { Input } from '#/components/ui/input'
import { ScrollArea } from '#/components/ui/scroll-area'
import { Skeleton } from '#/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  Table,
  TableBody,
  TableErrorRow,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { cn } from 'cn'

import { MediaBreadcrumb } from './media-breadcrumb'
import { MediaBrowserSkeleton, mediaGridClassName } from './media-skeleton'
import { MediaMoveDialog } from './media-move-dialog'
import { MediaDragOverlay } from './media-drag-overlay'
import { MediaGridEntry, MediaTableRow } from './media-entry'
import { parentMediaPath } from './media-model'
import { MediaUploadError, useMediaUpload } from './media-upload'
import { useRepository } from '#/features/repository/repository-context'

import type { CollisionDetection, DragEndEvent } from '@dnd-kit/core'
import type { MediaDirectoryData, MediaEntry, MediaView } from './media-model'

export interface MediaCoordinates {
  owner: string
  repo: string
  branch: string
  name: string
}

export interface MediaBrowserProps {
  coordinates: MediaCoordinates
  path?: string
  onPathChange?: (path: string) => void
  extensions?: string[]
  onSelect?: (path: string) => void
  onSelectMany?: (paths: string[]) => void
  selectionLimit?: number
  selected?: string[]
  manage?: boolean
  showBreadcrumb?: boolean
  variant?: 'embedded' | 'page'
  className?: string
}

const pointerSensorOptions = { activationConstraint: { distance: 8 } }

// A sticky breadcrumb can cover a folder. Only the visible target accepts the drop.
const mediaDropTarget: CollisionDetection = ({
  pointerCoordinates,
  droppableContainers,
}) => {
  if (!pointerCoordinates) return []
  const hit = document.elementFromPoint(
    pointerCoordinates.x,
    pointerCoordinates.y,
  )
  const target = droppableContainers.find(({ node }) =>
    node.current?.contains(hit),
  )
  return target ? [{ id: target.id }] : []
}

function MediaViewControls({
  initialView,
  disabled,
  onChange,
}: {
  initialView: MediaView
  disabled: boolean
  onChange: (view: MediaView) => void
}) {
  const { t: _t } = useUiMessages()
  const [selectedView, setSelectedView] = useState(initialView)
  const itemClassName =
    'text-muted-foreground hover:text-foreground data-[state=off]:hover:bg-transparent data-[state=on]:text-foreground'
  return (
    <ToggleGroup
      aria-label={_t({ message: 'Media view' })}
      spacing={0}
      type="single"
      value={selectedView}
      variant="outline"
      onValueChange={(value) => {
        if (value !== 'grid' && value !== 'list') return
        setSelectedView(value)
        startTransition(() => onChange(value))
        try {
          saveMediaView(value)
        } catch {
          // Keep the selected view for this session when storage is unavailable.
        }
      }}
    >
      <ToggleGroupItem
        aria-label={_t({ message: 'Grid view' })}
        className={itemClassName}
        disabled={disabled}
        value="grid"
      >
        <HugeiconsIcon aria-hidden="true" icon={Grid2X2} />
      </ToggleGroupItem>
      <ToggleGroupItem
        aria-label={_t({ message: 'List view' })}
        className={itemClassName}
        disabled={disabled}
        value="list"
      >
        <HugeiconsIcon aria-hidden="true" icon={List} />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

export function MediaBrowser({
  coordinates,
  path,
  onPathChange,
  extensions,
  onSelect,
  onSelectMany,
  selected = [],
  selectionLimit = 1,
  manage = true,
  showBreadcrumb = true,
  variant = 'embedded',
  className,
}: MediaBrowserProps) {
  const { t: _t, i18n: mediaI18n } = useUiMessages()

  const conflict = useUploadConflictDialog()
  const fieldPrefix = useId()
  const resultsRef = useRef<HTMLDivElement>(null)
  const dialogFilePath = useRef<string | null>(null)
  const [localPath, setLocalPath] = useState(path)
  const currentPath = path ?? localPath
  const [search, setSearch] = useState('')
  const [view, setView] = useState<MediaView>(readMediaView)
  const query = useDeferredValue(search.trim())
  const [pagination, setPagination] = useState({ scope: '', page: 0 })
  const shownFolder = currentPath ?? ''
  const pageScope = JSON.stringify([shownFolder, query])
  const page = pagination.scope === pageScope ? pagination.page : 0
  const folderView = useMediaDirectory(
    coordinates.name,
    shownFolder,
    page,
    query,
    extensions,
  )
  const operations = useMediaOperations(coordinates.name)
  const upload = useMediaUpload(coordinates.name)
  const { canReplaceMedia, repoId, branch } = useRepository()
  const jobs = useMediaJobs(mediaScope(repoId, branch, coordinates.name))
  // While the next folder or page loads, the previous one stays on screen (inert).
  const shown = useRef<MediaDirectoryData | undefined>(undefined)
  if (folderView.data) shown.current = folderView.data
  const data = folderView.data ?? shown.current
  const loadError =
    folderView.view.status === 'refused'
      ? new RepoOpenError(
          folderView.view.refusal as Refusal,
          refusalMessage(folderView.view.refusal),
        )
      : folderView.view.status === 'ended'
        ? new Error('The repository closed')
        : undefined
  // A failed load leaves the previous folder on screen but usable, so its retry can be reached.
  const placeholder = !folderView.data && Boolean(data) && !loadError
  const retry = () => {
    if (
      folderView.view.status === 'refused' ||
      folderView.view.status === 'ended'
    )
      folderView.view.retry()
  }
  const mounted = useRef(false)
  const currentView = useRef('')
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [folderOpen, setFolderOpen] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [renameEntry, setRenameEntry] = useState<MediaEntry | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteEntry, setDeleteEntry] = useState<MediaEntry | null>(null)
  const [draggingFiles, setDraggingFiles] = useState(false)
  const fileDragDepth = useRef(0)
  const [moveEntry, setMoveEntry] = useState<MediaEntry | null>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const sensors = useSensors(useSensor(PointerSensor, pointerSensorOptions))
  const folderPending = !folderView.data && !loadError
  const manifestUnavailable = Boolean(loadError) && !data
  const configuredLabel = data?.media.defaultLabel
    ? undefined
    : data?.media.label
  const rootPath = data?.media.rootPath ?? currentPath ?? ''
  const mediaDenial = accessDenialFrom(loadError)
  const directoryPath = placeholder
    ? currentPath || rootPath
    : data?.media.path || currentPath || rootPath
  const libraryLabel =
    data?.media.defaultLabel ||
    (!data && !configuredLabel && coordinates.name === 'default')
      ? _t({ message: 'Media' })
      : (data?.media.label ?? configuredLabel ?? coordinates.name)
  const folder =
    directoryPath === rootPath
      ? libraryLabel
      : directoryPath.split('/').at(-1) || libraryLabel
  currentView.current = JSON.stringify([
    coordinates.owner.toLowerCase(),
    coordinates.repo.toLowerCase(),
    coordinates.branch,
    coordinates.name,
    directoryPath,
  ])
  const uploading = jobs.some(
    (job) => job.kind === 'upload' && job.directory === directoryPath,
  )
  /** The label of each row a pending job is changing; a deleted row is hidden instead. */
  const pending = useMemo(() => {
    const result = new Map<string, string>()
    for (const job of jobs) {
      if (job.kind === 'upload')
        result.set(`__pending__/${job.id}`, _t({ message: 'Uploading…' }))
      if (job.kind === 'folder')
        result.set(`__pending__/${job.id}`, _t({ message: 'Creating…' }))
      if (job.kind === 'rename')
        result.set(job.path, _t({ message: 'Renaming…' }))
      if (job.kind === 'move') result.set(job.path, _t({ message: 'Moving…' }))
    }
    return result
  }, [jobs, mediaI18n])
  const entries = useMemo(
    () =>
      folderPending || !data
        ? []
        : [
            ...jobs.flatMap((job): MediaEntry[] =>
              job.kind === 'folder' && job.directory === directoryPath
                ? [
                    {
                      id: `__pending__/${job.id}`,
                      path: `__pending__/${job.id}`,
                      type: 'dir',
                      name: job.path.split('/').at(-1) ?? job.path,
                      sha: null,
                      size: null,
                      contentType: null,
                    },
                  ]
                : [],
            ),
            ...data.entries.filter(
              (entry) =>
                !jobs.some(
                  (job) => job.kind === 'delete' && job.path === entry.path,
                ),
            ),
            ...jobs.flatMap((job): MediaEntry[] =>
              job.kind === 'upload' && job.directory === directoryPath
                ? [
                    {
                      id: `__pending__/${job.id}`,
                      path: `__pending__/${job.id}`,
                      type: 'file',
                      name: job.file.name,
                      sha: null,
                      size: job.file.size,
                      contentType: job.file.type,
                    },
                  ]
                : [],
            ),
          ],
    [folderPending, data, jobs, directoryPath],
  )
  const total = data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / MEDIA_PAGE_SIZE))
  const first = page * MEDIA_PAGE_SIZE + 1
  const last = Math.min((page + 1) * MEDIA_PAGE_SIZE, total)
  const changePage = (next: number) => {
    setPagination({ scope: pageScope, page: next })
    resultsRef.current?.scrollIntoView({ block: 'start' })
  }
  const selectedPaths = new Set(selected)
  const selecting = Boolean(onSelect || onSelectMany)
  const canCreateDirectory = manage && Boolean(data)
  const canUpload = manage && Boolean(data)
  const acceptsFileDrop = canUpload && !uploading && !folderPending
  const canMove = manage && Boolean(data) && !folderPending
  const canRename = manage && Boolean(data)
  const canDelete = manage && Boolean(data)
  const creatingFolder = jobs.some(
    (job) => job.kind === 'folder' && job.directory === directoryPath,
  )
  const changingEntry = (kind: 'rename' | 'delete', entry: MediaEntry | null) =>
    Boolean(
      entry && jobs.some((job) => job.kind === kind && job.path === entry.path),
    )
  const renaming = changingEntry('rename', renameEntry)
  const deleting = changingEntry('delete', deleteEntry)

  const navigate = useCallback(
    (next: string) => {
      setSearch('')
      setFolderOpen(false)
      setRenameEntry(null)
      setDeleteEntry(null)
      setMoveEntry(null)
      if (onPathChange) onPathChange(next)
      else setLocalPath(next)
    },
    [onPathChange],
  )

  const openRename = useCallback((entry: MediaEntry) => {
    dialogFilePath.current = entry.path
    setRenameEntry(entry)
    setRenameValue(entry.name)
  }, [])

  const openMove = useCallback((entry: MediaEntry) => {
    dialogFilePath.current = entry.path
    setMoveEntry(entry)
  }, [])

  const openDelete = useCallback((entry: MediaEntry) => {
    dialogFilePath.current = entry.path
    setDeleteEntry(entry)
  }, [])

  function restoreFileFocus(event: Event) {
    const filePath = dialogFilePath.current
    const results = resultsRef.current
    if (filePath === null || !results) return
    dialogFilePath.current = null
    event.preventDefault()
    // An empty path names no file: the one the dialog was about was deleted.
    const trigger = filePath
      ? results.querySelector<HTMLButtonElement>(
          `[data-media-path="${CSS.escape(filePath)}"] button[aria-haspopup="menu"]`,
        )
      : null
    const target = trigger ?? results
    target.focus({ preventScroll: true })
  }

  function sameView(origin: string) {
    return mounted.current && currentView.current === origin
  }
  /** Answers whether `change` went through; the operation reports its own failure. */
  async function wentThrough(change: Promise<unknown>) {
    try {
      await change
      return true
    } catch {
      return false
    }
  }
  function reportCopyConflict(cause: unknown, destination: string) {
    if (!isCopyConflict(cause)) return false
    notifyError(cause, MEDIA_COPY_CONFLICT, {
      title: _t({ message: 'Original file changed' }),
      description: _t({
        message: `Both files were kept. Copy saved to ${destination}.`,
      }),
      duration: 12_000,
    })
    return true
  }
  async function uploadFiles(files: FileList | File[]) {
    const values = Array.from(files).slice(
      0,
      selecting && Number.isFinite(selectionLimit) ? selectionLimit : undefined,
    )
    if (!canUpload || uploading || !values.length) return
    const origin = currentView.current
    try {
      const paths = await upload({
        resolveConflict: conflict.resolveConflict,
        directory:
          !folderPending && data?.total === data?.entries.length
            ? {
                entries: data?.entries ?? [],
                media: {
                  capabilities: { replace: canReplaceMedia },
                  rename: data?.media.rename,
                },
              }
            : undefined,
        notificationId: crypto.randomUUID(),
        extensions,
        rename: data?.media.rename,
        isActive: () => mounted.current,
        files: values,
        path: directoryPath,
      })
      if (paths.length && sameView(origin)) {
        if (onSelectMany) onSelectMany(paths)
        else if (onSelect) paths.forEach(onSelect)
      }
    } catch (cause) {
      if (
        sameView(origin) &&
        cause instanceof MediaUploadError &&
        cause.paths.length
      ) {
        if (onSelectMany) onSelectMany(cause.paths)
        else if (onSelect) cause.paths.forEach(onSelect)
      }
    }
  }
  async function createFolder() {
    const filename = folderName.trim()
    if (!canCreateDirectory || !filename || creatingFolder) return
    const origin = currentView.current
    const created = await wentThrough(
      operations.createFolder(
        [directoryPath, filename].filter(Boolean).join('/'),
      ),
    )
    if (created && sameView(origin)) {
      setFolderName('')
      setFolderOpen(false)
    }
  }
  async function rename() {
    const entry = renameEntry
    const filename = renameValue.trim()
    if (!canRename || !entry?.sha || !filename || renaming) return
    const origin = currentView.current
    const destination = [mediaParent(entry.path), filename]
      .filter(Boolean)
      .join('/')
    let copied = false
    const renamed = await wentThrough(
      operations.rename(entry, destination).catch((cause: unknown) => {
        copied = reportCopyConflict(cause, destination)
        throw cause
      }),
    )
    if ((renamed || copied) && sameView(origin)) {
      if (dialogFilePath.current === entry.path)
        dialogFilePath.current = destination
      setRenameEntry((current) => (current === entry ? null : current))
    }
  }
  async function remove() {
    const entry = deleteEntry
    if (!canDelete || !entry?.sha || deleting) return
    const origin = currentView.current
    const removed = await wentThrough(operations.remove(entry))
    if (removed && sameView(origin)) {
      // The view may show the file until the Repo's next change: focus returns to the results.
      if (dialogFilePath.current === entry.path) dialogFilePath.current = ''
      setDeleteEntry(null)
    }
  }
  async function move(entry: MediaEntry, destination: string) {
    const sourceDirectory = mediaParent(entry.path)
    if (
      !canMove ||
      !entry.sha ||
      entry.type !== 'file' ||
      destination === sourceDirectory ||
      pending.has(entry.path) ||
      pending.has(destination)
    )
      return
    const newPath = [destination, entry.name].filter(Boolean).join('/')
    const origin = currentView.current
    let copied = false
    const moved = await wentThrough(
      operations.move(entry, newPath).catch((cause: unknown) => {
        copied = reportCopyConflict(cause, newPath)
        throw cause
      }),
    )
    if ((moved || copied) && sameView(origin))
      setMoveEntry((current) => (current === entry ? null : current))
  }

  function dropFile({ active, over }: DragEndEvent) {
    const entry = active.data.current?.entry as MediaEntry | undefined
    const destination = over?.data.current?.destination
    if (entry && typeof destination === 'string') void move(entry, destination)
  }

  function entryProps(entry: MediaEntry) {
    return {
      coordinates,
      entry,
      pending: pending.get(entry.path),
      selected: selectedPaths.has(entry.path),
      canMove,
      canRename,
      canDelete,
      onNavigate: navigate,
      onSelect,
      onRename: openRename,
      onMove: openMove,
      onDelete: openDelete,
    }
  }

  const searchControl = (
    <SearchInput
      aria-label={_t({ message: 'Search media…' })}
      disabled={folderPending}
      placeholder={_t({ message: 'Search media…' })}
      value={search}
      onChange={(event) => setSearch(event.target.value)}
    />
  )
  const viewControls = (
    <MediaViewControls
      initialView={view}
      disabled={folderPending}
      onChange={setView}
    />
  )
  const showPendingManageControls = manage && !data
  const manageControls =
    canCreateDirectory || canUpload || showPendingManageControls ? (
      <>
        {canCreateDirectory || showPendingManageControls ? (
          <Button
            aria-label={_t({ message: 'New folder' })}
            disabled={folderPending || !canCreateDirectory}
            size="icon"
            variant="outline"
            onClick={() => setFolderOpen(true)}
          >
            <HugeiconsIcon aria-hidden="true" icon={FolderPlus} />
          </Button>
        ) : null}
        {canUpload || showPendingManageControls ? (
          <>
            <Button
              aria-label={_t({ message: 'Upload' })}
              className="max-md:size-8 max-md:p-0 max-md:has-data-[icon=inline-start]:pl-0 max-md:has-data-[icon=inline-end]:pr-0"
              aria-busy={uploading}
              disabled={folderPending || !canUpload || uploading}
              onClick={() => uploadInputRef.current?.click()}
            >
              <HugeiconsIcon
                aria-hidden="true"
                icon={Upload}
                className={uploading ? 'max-md:hidden' : undefined}
                data-icon="inline-start"
              />
              <span className="hidden md:inline">
                <UiTrans>Upload</UiTrans>
              </span>
              {uploading ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </Button>
            <input
              multiple
              className="sr-only"
              disabled={folderPending || !canUpload || uploading}
              ref={uploadInputRef}
              type="file"
              accept={extensions?.map((value) => `.${value}`).join(',')}
              onChange={(event) => {
                void uploadFiles(event.target.files ?? [])
                event.target.value = ''
              }}
            />
          </>
        ) : null}
      </>
    ) : null
  const repositoryActionControls = data ? (
    <RepositoryActionButtons
      actions={data.media.actions}
      disabled={folderPending}
      context={{
        type: 'media',
        name: data.media.name,
        path: data.media.path,
        data: {
          label: data.media.label,
          input: data.media.rootPath,
          output: data.media.output,
        },
      }}
    />
  ) : null
  const tableResults = (
    <Table containerClassName="rounded-xl border bg-card">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>
            <UiTrans>Name</UiTrans>
          </TableHead>
          <TableHead>
            <UiTrans>Size</UiTrans>
          </TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {!entries.length && !loadError ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={3}
              className="text-center text-muted-foreground"
            >
              {search
                ? _t({ message: 'No matching media.' })
                : _t({ message: 'No media yet.' })}
            </TableCell>
          </TableRow>
        ) : null}
        {entries.map((entry) => (
          <MediaTableRow key={entry.path} {...entryProps(entry)} />
        ))}
        {loadError ? (
          <TableErrorRow
            colSpan={3}
            message={
              folderView.data
                ? _t({
                    message:
                      'Could not refresh media. The displayed results may be out of date.',
                  })
                : _t({ message: 'Could not load media.' })
            }
            onRetry={retry}
          />
        ) : null}
      </TableBody>
    </Table>
  )
  const emptyResults = (
    <Empty className="min-h-64">
      <EmptyHeader>
        <EmptyTitle>
          {search
            ? _t({ message: 'No matching media' })
            : _t({ message: 'No media yet' })}
        </EmptyTitle>
        <EmptyDescription>
          {search
            ? _t({ message: 'Try a different search.' })
            : _t({
                message: 'Upload a file or create a folder to get started.',
              })}
        </EmptyDescription>
      </EmptyHeader>
      {search ? (
        <EmptyContent>
          <Button size="sm" variant="outline" onClick={() => setSearch('')}>
            <UiTrans>Clear search</UiTrans>
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  )
  const gridResults = (
    <div className={mediaGridClassName}>
      {entries.map((entry) => (
        <MediaGridEntry key={entry.path} {...entryProps(entry)} />
      ))}
    </div>
  )
  const centerEmptyGrid =
    view === 'grid' &&
    (manifestUnavailable ||
      (!folderPending && Boolean(data) && !entries.length))
  const mediaResults = (
    <div
      ref={resultsRef}
      role="region"
      aria-label={_t({ message: 'Media' })}
      tabIndex={-1}
      className={cn(
        variant === 'page' && 'scroll-mt-16',
        centerEmptyGrid && 'flex min-h-0 flex-1 flex-col',
      )}
      aria-busy={placeholder}
      inert={placeholder}
    >
      {loadError && data && view !== 'list' ? (
        <LoadError
          error={loadError}
          message={_t({ message: 'Could not refresh media.' })}
          stale
          onRetry={retry}
        />
      ) : null}
      {manifestUnavailable ? (
        view === 'list' ? (
          tableResults
        ) : (
          <Empty role="alert" className="min-h-64">
            <EmptyHeader>
              <EmptyTitle>
                <UiTrans>Could not load media</UiTrans>
              </EmptyTitle>
              <EmptyDescription>
                {mediaDenial
                  ? userFacingError(loadError, '', mediaI18n)
                  : _t({ message: 'Please try again.' })}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {mediaDenial?.actionUrl ? (
                <Button asChild size="sm" variant="outline">
                  <a href={mediaDenial.actionUrl} rel="noreferrer">
                    <UiTrans>Learn more</UiTrans>
                  </a>
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={retry}>
                  <UiTrans>Try again</UiTrans>
                </Button>
              )}
            </EmptyContent>
          </Empty>
        )
      ) : folderPending || !data ? (
        <MediaBrowserSkeleton view={view} />
      ) : view === 'list' ? (
        tableResults
      ) : entries.length ? (
        gridResults
      ) : (
        emptyResults
      )}
      {!folderPending && !manifestUnavailable && pageCount > 1 ? (
        <nav
          aria-label={_t({ message: 'Media pagination' })}
          className="mt-4 flex items-center justify-between gap-2"
        >
          <span className="text-sm text-muted-foreground">
            <UiTrans>
              {first}–{last} of {total}
            </UiTrans>
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => changePage(page - 1)}
            >
              <UiTrans>Previous</UiTrans>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page === pageCount - 1}
              onClick={() => changePage(page + 1)}
            >
              <UiTrans>Next</UiTrans>
            </Button>
          </div>
        </nav>
      ) : null}
    </div>
  )

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={mediaDropTarget}
      onDragEnd={dropFile}
    >
      <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', className)}>
        <RepositoryPageHeader
          className={cn(
            'shrink-0',
            variant === 'embedded' &&
              'mb-2 min-h-0 border-0 bg-transparent p-0 md:min-h-0 md:p-0',
          )}
          refreshing={placeholder}
          toolbar={searchControl}
          actions={
            <>
              {viewControls}
              {manageControls}
              {repositoryActionControls}
            </>
          }
        >
          {showBreadcrumb &&
            (variant === 'page' || directoryPath !== rootPath) &&
            (data || manifestUnavailable ? (
              <MediaBreadcrumb
                compact={variant === 'embedded'}
                label={libraryLabel}
                path={directoryPath}
                rootPath={rootPath}
                onNavigate={navigate}
                allowDrop={canMove}
              />
            ) : (
              <Skeleton className="h-5 w-40" />
            ))}
          {!showBreadcrumb && directoryPath !== rootPath && (
            <Button
              aria-label={_t({ message: 'Parent folder' })}
              className="sm:hidden"
              size="icon"
              variant="outline"
              onClick={() => navigate(parentMediaPath(directoryPath, rootPath))}
            >
              <HugeiconsIcon aria-hidden="true" icon={ArrowUp} />
            </Button>
          )}
        </RepositoryPageHeader>
        <section
          className="relative flex min-h-0 flex-1 flex-col"
          onDragEnter={(event) => {
            if (acceptsFileDrop && event.dataTransfer.types.includes('Files')) {
              event.preventDefault()
              fileDragDepth.current++
              setDraggingFiles(true)
            }
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files'))
              event.preventDefault()
          }}
          onDragLeave={() => {
            // Moving over children enters the new target before leaving the old one.
            if (fileDragDepth.current > 0 && --fileDragDepth.current === 0)
              setDraggingFiles(false)
          }}
          onDrop={(event) => {
            fileDragDepth.current = 0
            setDraggingFiles(false)
            if (!event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            if (acceptsFileDrop) void uploadFiles(event.dataTransfer.files)
          }}
        >
          <div
            className={cn(
              'md:hidden',
              variant === 'page' ? 'px-4 pb-4' : 'pb-2',
            )}
          >
            {searchControl}
          </div>
          {variant === 'embedded' && !centerEmptyGrid ? (
            <ScrollArea className="min-h-0 flex-1">{mediaResults}</ScrollArea>
          ) : variant === 'page' ? (
            <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 md:p-6">
              {mediaResults}
            </div>
          ) : (
            mediaResults
          )}
          {draggingFiles && acceptsFileDrop ? (
            <div className="pointer-events-none absolute inset-0 z-10">
              <div
                className={cn(
                  'flex h-full max-h-full p-2',
                  variant === 'page' &&
                    'sticky top-12 h-[calc(100dvh-3rem)] md:top-16 md:h-[calc(100dvh-4rem)]',
                )}
              >
                <div
                  data-media-upload-overlay
                  className="grid min-w-0 flex-1 place-items-center rounded-xl border-2 border-ring bg-ring/10 p-4"
                >
                  <div
                    role="status"
                    className="max-w-full rounded-full bg-ring px-3 py-1 wrap-anywhere text-center text-[13px] leading-[18px] font-medium text-neutral-950"
                  >
                    <UiTrans>Drop files into “{folder}”</UiTrans>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {conflict.dialog}
      <MediaDragOverlay />
      {moveEntry && (
        <MediaMoveDialog
          coordinates={coordinates}
          entry={moveEntry}
          rootPath={rootPath}
          label={
            data?.media.defaultLabel
              ? _t({ message: 'Media' })
              : (data?.media.label ?? coordinates.name)
          }
          moving={pending.has(moveEntry.path)}
          onClose={() => setMoveEntry(null)}
          onCloseAutoFocus={restoreFileFocus}
          onMove={(destination) => void move(moveEntry, destination)}
        />
      )}

      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <UiTrans>New folder</UiTrans>
            </DialogTitle>
            <DialogDescription>
              <UiTrans>Create a folder under {directoryPath}.</UiTrans>
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={`${fieldPrefix}-folder`}>
              <UiTrans>Folder name</UiTrans>
            </FieldLabel>{' '}
            <Input
              id={`${fieldPrefix}-folder`}
              autoFocus
              placeholder={_t({ message: 'Folder name' })}
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && folderName.trim())
                  void createFolder()
              }}
            />
          </Field>
          <DialogFooter showCloseButton>
            <Button
              aria-busy={creatingFolder}
              disabled={creatingFolder || !folderName.trim()}
              onClick={() => void createFolder()}
            >
              <UiTrans>Create folder</UiTrans>
              {creatingFolder ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!renameEntry}
        onOpenChange={(open) => {
          if (!open) setRenameEntry(null)
        }}
      >
        <DialogContent onCloseAutoFocus={restoreFileFocus}>
          <DialogHeader>
            <DialogTitle>
              <UiTrans>Rename file</UiTrans>
            </DialogTitle>
            <DialogDescription>
              <UiTrans>
                Update any content that links to the old filename.
              </UiTrans>
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={`${fieldPrefix}-filename`}>
              <UiTrans>Filename</UiTrans>
            </FieldLabel>{' '}
            <Input
              id={`${fieldPrefix}-filename`}
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && renameValue.trim()) void rename()
              }}
            />
          </Field>
          <DialogFooter showCloseButton>
            <Button
              aria-busy={renaming}
              disabled={renaming || !renameValue.trim()}
              onClick={() => void rename()}
            >
              <UiTrans>Rename</UiTrans>
              {renaming ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!deleteEntry}
        onOpenChange={(open) => {
          if (!open) setDeleteEntry(null)
        }}
      >
        <AlertDialogContent onCloseAutoFocus={restoreFileFocus}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <UiTrans>Delete {deleteEntry?.name}?</UiTrans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <UiTrans>
                Deleting this file can break links to it in your content.
              </UiTrans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <UiTrans>Cancel</UiTrans>
            </AlertDialogCancel>
            <AlertDialogAction
              aria-busy={deleting}
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault()
                void remove()
              }}
            >
              <UiTrans>Delete</UiTrans>
              {deleting ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  )
}
