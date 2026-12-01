import { useDuplicateEntry } from '#/features/drafts/use-duplicate-entry'
import { CollectionHeader, CollectionLayout } from './collection-header'
import { plural } from '@lingui/core/macro'
import { joinGitPath } from '#/shared/git-path'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import {
  collectionLocalePreference,
  rememberTranslationPreference,
} from '#/features/editor/translation-preferences'
import { parseLocalizedPath, localizedPath } from '#/lib/i18n'
import { Spinner } from '#/components/ui/spinner'
import { HugeiconsIcon } from '@hugeicons/react'
import ChevronDown from '@hugeicons/core-free-icons/ChevronDownIcon'
import { useEntryActions } from '#/features/content/use-entry-actions'
import { useEntryReader } from '#/features/content/use-entry-reader'
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { getRouteApi, useRouter } from '@tanstack/react-router'

import { isContentField } from '#/lib/content-field'
import { ErrorAlert } from '#/components/error-alert'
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { CollectionTable } from '#/features/collections/collection-table'
import { collectionViewModel } from '#/features/collections/collection-model'
import {
  collectionRows,
  type CollectionItem,
  type CollectionSchema,
} from '#/features/collections/collection-data'
import { configuredMediaSchemas } from '#/shared/configuration-content'
import { useRepository } from '#/features/repository/repository-context'
import { useHeldView } from '#/features/repository/use-held-view'
import { useRepoOperation } from '#/features/repository/use-repo-operation'
import {
  refusalMessage,
  useRepoView,
  type CollectionPage as CollectionView,
  type Frozen,
  type Projection,
} from '#/place'

type FileItem = Extract<CollectionItem, { type: 'file' }>

/** Rows per page of the `collection` view (§5.3: at most 100). */
export const COLLECTION_PAGE = 25
/** The first page of an expanded folder in the tree layout. */
const FOLDER_PAGE = 100

export interface CollectionSorting {
  id: string
  desc: boolean
}

interface ExpandedFolder {
  directory: string
  loading: boolean
  contents?: CollectionItem[]
  parseErrorPaths?: string[]
  error?: string
}

const Route = getRouteApi('/github/$owner/$repo/$branch/collection/$name')

function viewLocale(collection: CollectionSchema) {
  return collection.i18n && collection.locale
    ? { tag: 'Some' as const, value: collection.locale }
    : { tag: 'None' as const }
}

/** One expanded folder of the tree: its own page of the `collection` view. */
function CollectionFolder({
  collection,
  directory,
  onChange,
}: {
  collection: CollectionSchema
  directory: string
  onChange: (state: Omit<ExpandedFolder, 'directory'>) => void
}) {
  const view = useRepoView('collection', {
    branch: useRepository().branch,
    name: collection.name,
    folder: directory,
    locale: viewLocale(collection),
    search: '',
    sort: '',
    dir: { tag: 'Asc' },
    page: 0,
    size: FOLDER_PAGE,
  })
  const report = useRef(onChange)
  report.current = onChange
  useEffect(() => {
    if (view.status === 'ready')
      report.current({
        loading: false,
        error: undefined,
        ...collectionRows(collection, view.value.items),
      })
    else if (view.status === 'refused')
      report.current({ loading: false, error: refusalMessage(view.refusal) })
    else if (view.status === 'ended')
      report.current({ loading: false, error: 'The repository closed' })
  }, [view, collection])
  return null
}

export function CollectionPage({
  collection,
}: {
  collection: CollectionSchema
}) {
  const { t: _t } = useUiMessages()

  const params = Route.useParams()
  const search = Route.useSearch()
  const { collectionLocale, authentication } = Route.useRouteContext()
  const userId = authentication.user?.id
  const repository = useRepository()
  const router = useRouter()
  const entryActions = useEntryActions()
  const media = useMemo(
    () => configuredMediaSchemas(repository.configuration ?? {}),
    [repository.configuration],
  )
  const preferenceScope = `collection:${JSON.stringify([repository.repoId, params.branch, params.name])}`
  const restored = useRef<string | null>(null)
  useEffect(() => {
    if (!userId) return
    const scope = JSON.stringify([userId, preferenceScope])
    if (restored.current === scope) return
    restored.current = scope
    const remembered = collectionLocalePreference(
      userId,
      preferenceScope,
      collection.i18n,
    )
    if (remembered && search.locale === undefined) {
      void router.navigate({
        to: '.',
        search: { ...search, locale: remembered },
        replace: true,
        resetScroll: false,
      })
    }
  }, [userId, preferenceScope, search.locale, collection.i18n, router])
  const fields = useMemo(
    () =>
      Array.isArray(collection.fields)
        ? collection.fields.filter(isContentField)
        : [],
    [collection.fields],
  )
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [parseErrorsOpen, setParseErrorsOpen] = useState(false)
  const [folder, setFolder] = useState('')
  const folderCreation = useRepoOperation('folder.create')
  const refresh = useRepoOperation('cache.refresh')
  const [entrySaving, setSaving] = useState(false)
  const saving = entrySaving || folderCreation.busy
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [renaming, setRenaming] = useState<FileItem | undefined>()
  const [deleting, setDeleting] = useState<FileItem | undefined>()
  const [promoting, setPromoting] = useState<FileItem | undefined>()
  const [renamedFilename, setRenamedFilename] = useState('')
  const view =
    collection.view &&
    typeof collection.view === 'object' &&
    !Array.isArray(collection.view)
      ? collection.view
      : undefined
  const tableModel = useMemo(
    () => collectionViewModel({ fields, filename: collection.filename, view }),
    [collection.filename, fields, view],
  )
  const [tableSearch, setTableSearch] = useState(tableModel.initial.search)
  const [sorting, setSorting] = useState<CollectionSorting[]>(
    tableModel.initial.sorting,
  )
  const [pageIndex, setPageIndex] = useState(0)
  const nodeView =
    view?.node && typeof view.node === 'object' && !Array.isArray(view.node)
      ? view.node
      : undefined
  const nodeFilename =
    typeof nodeView?.filename === 'string' ? nodeView.filename : undefined

  const [expanded, setExpanded] = useState<
    Partial<Record<string, ExpandedFolder>>
  >({})
  useEffect(() => {
    setExpanded({})
    setTableSearch(tableModel.initial.search)
    setSorting(tableModel.initial.sorting)
    setPageIndex(0)
  }, [collection.name, collection.path, params.branch, tableModel.initial])
  useEffect(() => {
    setExpanded({})
  }, [collection.locale])

  const query = useDeferredValue(tableSearch)
  const [sort] = sorting
  const live = useRepoView('collection', {
    branch: params.branch,
    name: collection.name,
    folder: collection.path,
    locale: viewLocale(collection),
    search: query,
    sort: sort?.id ?? '',
    dir: sort?.desc ? { tag: 'Desc' } : { tag: 'Asc' },
    page: pageIndex,
    size: COLLECTION_PAGE,
  })
  const held = useHeldView(live)
  const isFetching = held.fetching
  const page = useMemo(
    () =>
      held.value
        ? collectionRows(collection, held.value.items)
        : { contents: [], parseErrorPaths: [] },
    [held.value, collection],
  )

  /** Previews a change of one row of the shown page; the Repo's reply reconciles it. */
  const projectRows = useCallback(
    (
      change: (
        items: Frozen<CollectionView>['items'],
      ) => Frozen<CollectionView>['items'],
    ) =>
      live.status === 'ready'
        ? (projection: Projection) => {
            const items = change(live.value.items)
            projection.value(live.subscription, {
              tag: 'Ok',
              value: {
                items: items as CollectionView['items'],
                total:
                  live.value.total -
                  BigInt(live.value.items.length - items.length),
              },
            })
          }
        : undefined,
    [live],
  )
  const withoutPath = (path: string) =>
    projectRows((items) =>
      items.filter((item) => item.tag !== 'Entry' || item.values[0] !== path),
    )
  const renamedPath = (path: string) => (destination: string) =>
    projectRows((items) =>
      items.map((item) =>
        item.tag === 'Entry' && item.values[0] === path
          ? { tag: 'Entry', values: [destination, item.values[1]] }
          : item,
      ),
    )!

  const currentDirectory = search.path ?? collection.rootPath
  const creatorHref = useCallback(
    (parent = currentDirectory) => {
      const pathname = `/github/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/${encodeURIComponent(params.branch)}/collection/${encodeURIComponent(params.name)}/new`
      const creationLocale = collection.locale ?? undefined
      const query = new URLSearchParams({
        ...(parent !== collection.rootPath ? { parent } : {}),
        ...(creationLocale ? { locale: creationLocale } : {}),
      })
      return `${pathname}${query.size ? '?' + query : ''}`
    },
    [params, collection, currentDirectory],
  )

  const readEntry = useEntryReader()
  const duplicateSource = useMemo(
    () => ({
      configuration: repository.configuration ?? undefined,
      entry: (path: string) => readEntry(params.name, path),
      collection: async () => ({
        ...collection,
        list: Boolean(collection.list),
      }),
    }),
    [repository.configuration, readEntry, params.name, collection],
  )
  const duplicateEntry = useDuplicateEntry(
    params,
    duplicateSource,
    collection.locale ?? undefined,
  )

  const toggleTreeEntry = useCallback(
    async (entry: CollectionItem) => {
      if (entry.type !== 'dir' && !entry.isNode) return
      if (expanded[entry.path]?.contents) return
      setExpanded((values) => ({
        ...values,
        [entry.path]: {
          directory: entry.type === 'file' ? entry.parentPath : entry.path,
          loading: true,
        },
      }))
    },
    [expanded],
  )
  const folderChanged = useCallback(
    (path: string) => (state: Omit<ExpandedFolder, 'directory'>) =>
      setExpanded((values) =>
        values[path]
          ? { ...values, [path]: { ...values[path], ...state } }
          : values,
      ),
    [],
  )

  async function promoteToNode(entry: FileItem) {
    if (!nodeFilename || !entry.sha) return
    const extension = collection.extension ? `.${collection.extension}` : ''
    const schema = {
      type: 'collection',
      path: collection.rootPath,
      i18n: collection.i18n,
    }
    const parsed =
      collection.i18n?.scheme === 'files'
        ? parseLocalizedPath(schema, entry.path)
        : undefined
    const canonical = parsed?.canonical ?? entry.path
    const basePath =
      extension && canonical.endsWith(extension)
        ? canonical.slice(0, -extension.length)
        : canonical
    const newPath = localizedPath(
      schema,
      `${basePath}/${nodeFilename}`,
      parsed?.locale ?? collection.locale ?? '',
    )
    const origin = router.state.location.href
    try {
      setSaving(true)
      const result = await entryActions.changePath(
        { branch: params.branch, name: params.name, path: entry.path },
        entry.sha,
        { newPath },
        undefined,
        undefined,
        renamedPath(entry.path),
      )
      if (
        result === null ||
        !mounted.current ||
        router.state.location.href !== origin
      )
        return
      setPromoting(undefined)
      void router.navigate({ to: creatorHref(basePath) })
    } catch {
      // The action boundary reports this failure.
    } finally {
      setSaving(false)
    }
  }

  async function createFolder() {
    const origin = router.state.location.href
    try {
      await folderCreation.run(
        {
          branch: params.branch,
          collection: params.name,
          path: joinGitPath(currentDirectory, folder),
        },
        {
          failureMessage: _t({ message: 'Could not create folder.' }),
          successMessage: _t({ message: 'Folder created' }),
        },
      )
      if (!mounted.current || router.state.location.href !== origin) return
      setCreatingFolder(false)
      setFolder('')
    } catch {
      // The action boundary reports this failure.
    }
  }

  async function commitRename() {
    if (!renaming?.sha || !renamedFilename.trim() || saving) return
    setSaving(true)
    try {
      const renamed = await entryActions.changeName(
        { branch: params.branch, name: params.name, path: renaming.path },
        renaming.sha,
        renamedFilename.trim(),
        undefined,
        undefined,
        renamedPath(renaming.path),
      )
      if (renamed !== null) setRenaming(undefined)
    } catch {
      // The action boundary reports this failure.
    } finally {
      setSaving(false)
    }
  }
  async function confirmDelete() {
    if (!deleting?.sha || saving) return
    setSaving(true)
    try {
      await entryActions.remove(
        { branch: params.branch, name: params.name, path: deleting.path },
        deleting.sha,
        undefined,
        undefined,
        withoutPath(deleting.path),
      )
      setDeleting(undefined)
    } catch {
      // The action boundary reports this failure.
    } finally {
      setSaving(false)
    }
  }

  const childRows = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(expanded).flatMap(([path, state]) =>
          state?.contents ? [[path, state.contents]] : [],
        ),
      ),
    [expanded],
  )
  const loadingRows = useMemo(
    () =>
      new Set(
        Object.entries(expanded).flatMap(([path, state]) =>
          state?.loading ? [path] : [],
        ),
      ),
    [expanded],
  )

  const canAddChild = useCallback(
    (entry: CollectionItem) =>
      tableModel.layout === 'tree' &&
      (entry.type === 'dir' ||
        entry.isNode ||
        Boolean(nodeFilename && collection.operations.rename)),
    [tableModel.layout, nodeFilename, collection.operations.rename],
  )

  const addChild = useCallback(
    (entry: CollectionItem) => {
      if (
        entry.type === 'file' &&
        !entry.isNode &&
        nodeFilename &&
        collection.operations.rename
      ) {
        setPromoting(entry)
        return
      }
      void router.navigate({
        to: creatorHref(entry.type === 'file' ? entry.parentPath : entry.path),
      })
    },
    [nodeFilename, collection.operations.rename, router, creatorHref],
  )

  const startRename = useCallback((entry: FileItem) => {
    setRenaming(entry)
    setRenamedFilename(entry.name)
  }, [])
  const parseErrorPaths = [
    ...new Set([
      ...page.parseErrorPaths,
      ...Object.values(expanded).flatMap(
        (entry) => entry?.parseErrorPaths ?? [],
      ),
    ]),
  ]
  const refreshingFiles = refresh.busy
  async function refreshFiles() {
    try {
      await refresh.run(
        { branch: params.branch, scope: { tag: 'Content' } },
        { failureMessage: _t({ message: 'Could not refresh files.' }) },
      )
    } catch {
      // The action boundary reports this failure.
    }
  }
  const failedFolder = Object.entries(expanded).find(
    ([, state]) => state?.error,
  )

  return (
    <CollectionLayout>
      <CollectionHeader
        collection={collection}
        params={params}
        filter={tableSearch}
        onFilterChange={setTableSearch}
        refreshing={isFetching}
        locale={collectionLocale}
        onLocaleChange={(locale) => {
          rememberTranslationPreference(userId, preferenceScope, locale)
          void router.navigate({
            to: '.',
            search: { ...search, locale },
            resetScroll: false,
          })
        }}
        onNewFolder={() => {
          setFolder('')
          setCreatingFolder(true)
        }}
        createHref={collection.operations.create ? creatorHref() : undefined}
      />

      <Dialog
        open={creatingFolder}
        onOpenChange={(open) => {
          setCreatingFolder(open)
          if (!open) {
            setFolder('')
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <UiTrans>Create a folder</UiTrans>
            </DialogTitle>
            <DialogDescription>
              <UiTrans>Choose a path under {collection.path}.</UiTrans>
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void createFolder()
            }}
          >
            <Field>
              <FieldLabel htmlFor="new-folder-path">
                <UiTrans>Folder path</UiTrans>
              </FieldLabel>
              <Input
                autoFocus
                id="new-folder-path"
                required
                placeholder={_t({ message: 'drafts or 2026/launches' })}
                value={folder}
                onChange={(event) => setFolder(event.target.value)}
              />
            </Field>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreatingFolder(false)}
              >
                <UiTrans>Cancel</UiTrans>
              </Button>
              <Button
                aria-busy={saving}
                disabled={saving || !folder.trim()}
                type="submit"
              >
                <UiTrans>Create folder</UiTrans>
                {saving ? (
                  <Spinner aria-hidden="true" data-icon="inline-end" />
                ) : null}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {parseErrorPaths.length ? (
        <Collapsible open={parseErrorsOpen} onOpenChange={setParseErrorsOpen}>
          <ErrorAlert
            title={<UiTrans>Some files may not load properly</UiTrans>}
            action={
              <div className="text-foreground">
                <Button
                  aria-busy={refreshingFiles}
                  disabled={refreshingFiles}
                  size="sm"
                  type="button"
                  variant="outline"
                  onClick={() => void refreshFiles()}
                >
                  <UiTrans>Refresh</UiTrans>
                  {refreshingFiles ? (
                    <Spinner aria-hidden="true" data-icon="inline-end" />
                  ) : null}
                </Button>
              </div>
            }
          >
            {parseErrorPaths.length === 1 ? (
              <div>
                <UiTrans>
                  We couldn't read {parseErrorPaths[0]}. Some fields may be
                  missing.
                </UiTrans>
              </div>
            ) : (
              <>
                <div>
                  {_t({
                    message: plural(parseErrorPaths.length, {
                      one: "We couldn't read # file. Some fields may be missing.",
                      other:
                        "We couldn't read # files. Some fields may be missing.",
                    }),
                  })}
                </div>
                <ul className="list-disc pl-4">
                  {parseErrorPaths.slice(0, 3).map((path) => (
                    <li key={path} className="break-all">
                      {path}
                    </li>
                  ))}
                </ul>
                {parseErrorPaths.length > 3 ? (
                  <>
                    <CollapsibleContent>
                      <ul className="list-disc pl-4">
                        {parseErrorPaths.slice(3).map((path) => (
                          <li key={path} className="break-all">
                            {path}
                          </li>
                        ))}
                      </ul>
                    </CollapsibleContent>
                    <CollapsibleTrigger
                      data-alert-link
                      className="inline-flex items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:[&>svg]:rotate-180"
                    >
                      {parseErrorsOpen
                        ? _t({ message: 'Show fewer files' })
                        : _t({ message: 'See all files' })}
                      <HugeiconsIcon
                        aria-hidden="true"
                        icon={ChevronDown}
                        className="size-4"
                      />
                    </CollapsibleTrigger>
                  </>
                ) : null}
              </>
            )}
          </ErrorAlert>
        </Collapsible>
      ) : null}

      {Object.entries(expanded).map(([path, state]) =>
        state ? (
          <CollectionFolder
            key={path}
            collection={collection}
            directory={state.directory}
            onChange={folderChanged(path)}
          />
        ) : null,
      )}
      <div aria-busy={isFetching} inert={isFetching}>
        <CollectionTable
          collection={collection}
          locale={collection.locale ?? undefined}
          key={`${params.owner}:${params.repo}:${params.branch}:${collection.name}:${collection.path}`}
          rowCount={Number(held.value?.total ?? 0n)}
          sorting={sorting}
          onSortingChange={(next) => {
            setSorting(next)
            setPageIndex(0)
          }}
          pageIndex={pageIndex}
          onPageChange={setPageIndex}
          canAddChild={canAddChild}
          canCreate={collection.operations.create}
          canDelete={collection.operations.delete}
          canRename={collection.operations.rename}
          children={childRows}
          data={page.contents}
          loading={loadingRows}
          media={media}
          model={tableModel}
          repository={params}
          search={tableSearch}
          onSearchChange={(next) => {
            setTableSearch(next)
            setPageIndex(0)
          }}
          onAddChild={addChild}
          onDuplicate={duplicateEntry}
          onDelete={setDeleting}
          onExpand={toggleTreeEntry}
          readError={
            held.refusal
              ? {
                  message:
                    held.refusal === 'ended'
                      ? _t({ message: 'The repository closed.' })
                      : refusalMessage(held.refusal),
                }
              : undefined
          }
          failedFolder={
            failedFolder
              ? {
                  path: failedFolder[0],
                  message: failedFolder[1]!.error!,
                }
              : undefined
          }
          onRename={startRename}
        />
      </div>

      {entryActions.confirmationDialog}
      <Dialog
        open={Boolean(renaming)}
        onOpenChange={(open) => {
          if (!open) setRenaming(undefined)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <UiTrans>Rename entry</UiTrans>
            </DialogTitle>
            <DialogDescription>
              <UiTrans>Change the filename for {renaming?.name}.</UiTrans>
            </DialogDescription>
          </DialogHeader>
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault()
              void commitRename()
            }}
          >
            <Field>
              <FieldLabel htmlFor="collection-entry-filename">
                <UiTrans>Filename</UiTrans>
              </FieldLabel>
              <Input
                id="collection-entry-filename"
                required
                value={renamedFilename}
                onChange={(event) => setRenamedFilename(event.target.value)}
              />
            </Field>
            <DialogFooter showCloseButton>
              <Button
                aria-busy={saving}
                disabled={saving || !renamedFilename.trim()}
                type="submit"
              >
                <UiTrans>Rename</UiTrans>
                {saving ? (
                  <Spinner aria-hidden="true" data-icon="inline-end" />
                ) : null}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(promoting)}
        onOpenChange={(open) => {
          if (!open) setPromoting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <UiTrans>Move this entry first?</UiTrans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {promoting && nodeFilename
                ? _t({
                    message: `${promoting.path} must become a node entry before it can contain children.`,
                  })
                : _t({
                    message:
                      'This entry must become a node before it can contain children.',
                  })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <UiTrans>Cancel</UiTrans>
            </AlertDialogCancel>
            <AlertDialogAction
              aria-busy={saving}
              disabled={saving}
              onClick={() => {
                if (promoting) void promoteToNode(promoting)
              }}
            >
              <UiTrans>Move and continue</UiTrans>
              {saving ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <UiTrans>Delete entry?</UiTrans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <UiTrans>
                This will delete {deleting?.name} from the repository. This
                action cannot be undone here. If this entry has a local draft,
                it will also be discarded.
              </UiTrans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <UiTrans>Cancel</UiTrans>
            </AlertDialogCancel>
            <AlertDialogAction
              aria-busy={saving}
              disabled={saving}
              variant="destructive"
              onClick={() => void confirmDelete()}
            >
              <UiTrans>Delete</UiTrans>
              {saving ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CollectionLayout>
  )
}
