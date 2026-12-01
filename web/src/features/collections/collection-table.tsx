import {
  CollectionDataCell,
  CollectionDataRow,
  CollectionTableLayout,
} from './collection-table-layout'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { HugeiconsIcon } from '@hugeicons/react'
import { Spinner } from '#/components/ui/spinner'
import { Fragment, memo, useEffect, useMemo } from 'react'
import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createExpandedRowModel,
  FlexRender,
  globalFilteringFeature,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import type { Cell } from '@tanstack/react-table'
import { Link } from '@tanstack/react-router'
import ArrowUpRight from '@hugeicons/core-free-icons/ArrowUpRight01Icon'
import ChevronDown from '@hugeicons/core-free-icons/ChevronDownIcon'
import EllipsisVertical from '@hugeicons/core-free-icons/EllipsisVerticalIcon'
import ChevronLeft from '@hugeicons/core-free-icons/ChevronLeftIcon'
import ChevronRight from '@hugeicons/core-free-icons/ChevronRightIcon'
import Folder from '@hugeicons/core-free-icons/Folder01Icon'
import Plus from '@hugeicons/core-free-icons/PlusIcon'

import { Button } from '#/components/ui/button'
import { useRepositoryGitHubLink } from '#/hooks/use-repository-github-link'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
} from '#/components/ui/pagination'
import { TableBody, TableCell, TableRow } from '#/components/ui/table'
import { cn } from 'cn'
import type { JsonValue } from '#/shared/json'
import type {
  CollectionItem,
  CollectionMedia,
  CollectionSchema,
} from './collection-data'
import { COLLECTION_PAGE, type CollectionSorting } from './collection-page'
import type { EntryId } from '#/place'

import { CollectionCell } from './collection-cell'
import { CreatingTitle } from './pending-creations'
import { collectionFluidColumn, collectionValue } from './collection-model'

import type { CollectionViewModel } from './collection-model'

export type { CollectionItem }
type FileItem = Extract<CollectionItem, { type: 'file' }>

interface RepositoryCoordinates {
  repoId?: string
  source?: string
  owner: string
  repo: string
  branch: string
  name: string
}

const features = tableFeatures({
  columnVisibilityFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  rowExpandingFeature,
  expandedRowModel: createExpandedRowModel(),
  rowPaginationFeature,
})

const helper = createColumnHelper<typeof features, CollectionItem>()

function entryValue(entry: CollectionItem, path: string) {
  if (entry.type === 'dir') return
  if (path === 'name') return entry.name
  return collectionValue(entry.fields, path)
}

function pageOptions(current: number, count: number) {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index)
  const values = new Set([0, count - 1, current - 1, current, current + 1])
  return [...values]
    .filter((value) => value >= 0 && value < count)
    .sort((left, right) => left - right)
}

export function CollectionTable({
  collection,
  locale,
  data,
  model,
  repository,
  media,
  children,
  loading,
  creating,
  canCreate,
  canRename,
  canDelete,
  canAddChild,
  onExpand,
  onAddChild,
  onDuplicate,
  onRename,
  onDelete,
  search,
  onSearchChange,
  rowCount,
  sorting,
  onSortingChange,
  pageIndex,
  onPageChange,
  readError,
  failedFolder,
}: {
  collection: CollectionSchema
  locale?: string
  data: CollectionItem[]
  model: CollectionViewModel
  repository: RepositoryCoordinates
  media: CollectionMedia
  children: Partial<Record<string, CollectionItem[]>>
  loading: ReadonlySet<string>
  /** Rows of entries a create call sent from this tab is still writing: shown, not opened. */
  creating: ReadonlyMap<string, EntryId>
  canCreate: boolean
  canRename: boolean
  canDelete: boolean
  canAddChild: (entry: CollectionItem) => boolean
  onExpand: (entry: CollectionItem) => Promise<void>
  onAddChild: (entry: CollectionItem) => void
  onDuplicate: (entry: FileItem) => void
  onRename: (entry: FileItem) => void
  onDelete: (entry: FileItem) => void
  search: string
  onSearchChange: (search: string) => void
  /** Rows on every page of the view; the table shows one page of them. */
  rowCount: number
  sorting: CollectionSorting[]
  onSortingChange: (sorting: CollectionSorting[]) => void
  pageIndex: number
  onPageChange: (page: number) => void
  readError?: { message: string }
  /** An expanded folder whose rows could not be read. */
  failedFolder?: { path: string; message: string }
}) {
  const { t: _t, i18n: tableI18n } = useUiMessages()
  const displayData = useMemo(
    // TanStack rebuilds its tree from the root data reference when expanded children change.
    () => [...data],
    [data, children],
  )
  const canViewGitHub = useRepositoryGitHubLink()
  const fluidColumn = collectionFluidColumn(model)
  const columns = useMemo(() => {
    const valueColumns = model.columns.map((column, index) =>
      helper.accessor((entry) => entryValue(entry, column.path), {
        id: column.path,
        enableGlobalFilter: false,
        enableSorting: model.sortFields.includes(column.path),
        sortUndefined: model.foldersFirst ? 'first' : 'last',
        cell: ({ row, getValue }) => {
          const entry = row.original
          const isPrimary = column.path === model.primary
          const isTreeControl = model.layout === 'tree' && index === 0
          const expandable = entry.type === 'dir' || entry.isNode
          const content =
            entry.type === 'dir' ? (
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <HugeiconsIcon
                  aria-hidden="true"
                  icon={Folder}
                  className="size-4"
                />
                <span className="truncate">{entry.name}</span>
              </span>
            ) : (
              <CollectionCell
                column={column}
                media={media}
                repository={repository}
                value={getValue() as JsonValue | undefined}
              />
            )

          if (entry.type === 'dir' && !isTreeControl && index !== 0) return null

          return (
            <div
              className={cn(
                'flex w-full min-w-0 items-center gap-1',
                column.path !== fluidColumn && 'max-w-48',
              )}
              style={
                isTreeControl
                  ? { paddingLeft: `${row.depth * 24}px` }
                  : undefined
              }
            >
              {isTreeControl ? (
                expandable ? (
                  <Button
                    aria-busy={loading.has(entry.path)}
                    aria-label={`${row.getIsExpanded() ? _t({ message: 'Collapse' }) : _t({ message: 'Expand' })} ${entry.name}`}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      if (row.getIsExpanded()) row.toggleExpanded(false)
                      else
                        void onExpand(entry).then(() =>
                          row.toggleExpanded(true),
                        )
                    }}
                  >
                    {loading.has(entry.path) ? (
                      <Spinner aria-hidden="true" />
                    ) : row.getIsExpanded() ? (
                      <HugeiconsIcon aria-hidden="true" icon={ChevronDown} />
                    ) : (
                      <HugeiconsIcon aria-hidden="true" icon={ChevronRight} />
                    )}
                  </Button>
                ) : (
                  <span className="size-8" />
                )
              ) : null}
              {entry.type === 'dir' && model.layout === 'list' ? (
                <Link
                  className="min-w-0 hover:underline"
                  params={repository}
                  search={{ path: entry.path, locale }}
                  to="/github/$owner/$repo/$branch/collection/$name"
                >
                  {content}
                </Link>
              ) : entry.type === 'file' &&
                isPrimary &&
                creating.has(entry.path) ? (
                <span className="min-w-0 flex-1 truncate font-medium">
                  <CreatingTitle
                    collection={collection}
                    entryId={creating.get(entry.path)!}
                    path={entry.path}
                  />
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    <UiTrans>Creating…</UiTrans>
                  </span>
                </span>
              ) : entry.type === 'file' && isPrimary ? (
                <Link
                  className="block min-w-0 flex-1 truncate font-medium hover:underline"
                  params={{ ...repository, _splat: entry.path }}
                  to="/github/$owner/$repo/$branch/collection/$name/entry/$"
                  search={{ locale }}
                >
                  {content}
                </Link>
              ) : (
                content
              )}
            </div>
          )
        },
      }),
    )

    return helper.columns([
      ...valueColumns,
      helper.display({
        id: 'actions',
        header: '',
        enableGlobalFilter: false,
        enableSorting: false,
        cell: ({ row }) => {
          const entry = row.original
          const addable = canAddChild(entry)
          return (
            <div className="flex justify-end">
              {entry.type === 'file' ? (
                <div className="flex items-center gap-2">
                  {creating.has(entry.path) ? (
                    <Button disabled size="sm" type="button" variant="outline">
                      {collection.editable !== false ? (
                        <UiTrans>Edit</UiTrans>
                      ) : (
                        <UiTrans>View</UiTrans>
                      )}
                    </Button>
                  ) : (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        params={{ ...repository, _splat: entry.path }}
                        to="/github/$owner/$repo/$branch/collection/$name/entry/$"
                        search={{ locale }}
                      >
                        {collection.editable !== false ? (
                          <UiTrans>Edit</UiTrans>
                        ) : (
                          <UiTrans>View</UiTrans>
                        )}
                      </Link>
                    </Button>
                  )}
                  {canViewGitHub || canRename || canDelete || canCreate ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          aria-label={_t({
                            message: `Actions for ${entry.name}`,
                          })}
                          disabled={creating.has(entry.path)}
                          size="icon-sm"
                          variant="outline"
                        >
                          <HugeiconsIcon
                            aria-hidden="true"
                            icon={EllipsisVertical}
                          />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-max min-w-32 max-w-[calc(100vw-2rem)]"
                      >
                        {canViewGitHub ? (
                          <DropdownMenuItem asChild>
                            <a
                              href={`https://github.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.repo)}/blob/${encodeURIComponent(repository.branch)}/${entry.path.split('/').map(encodeURIComponent).join('/')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="whitespace-nowrap"
                            >
                              <UiTrans>View on GitHub</UiTrans>{' '}
                              <HugeiconsIcon
                                aria-hidden="true"
                                icon={ArrowUpRight}
                                className="ml-auto opacity-50"
                              />
                            </a>
                          </DropdownMenuItem>
                        ) : null}
                        {canViewGitHub &&
                        (canRename || canDelete || canCreate) ? (
                          <DropdownMenuSeparator />
                        ) : null}
                        {canCreate && addable ? (
                          <DropdownMenuItem onSelect={() => onAddChild(entry)}>
                            <UiTrans>Add child</UiTrans>
                          </DropdownMenuItem>
                        ) : null}
                        {canCreate ? (
                          <DropdownMenuItem onSelect={() => onDuplicate(entry)}>
                            <UiTrans>Duplicate</UiTrans>
                          </DropdownMenuItem>
                        ) : null}
                        {canRename ? (
                          <DropdownMenuItem onSelect={() => onRename(entry)}>
                            <UiTrans>Rename</UiTrans>
                          </DropdownMenuItem>
                        ) : null}
                        {canDelete ? (
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => onDelete(entry)}
                          >
                            <UiTrans>Delete</UiTrans>
                          </DropdownMenuItem>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              ) : canCreate && addable ? (
                <Button
                  aria-label={_t({ message: `Add child to ${entry.name}` })}
                  size="icon-sm"
                  type="button"
                  variant="outline"
                  onClick={() => onAddChild(entry)}
                >
                  <HugeiconsIcon aria-hidden="true" icon={Plus} />
                </Button>
              ) : null}
            </div>
          )
        },
      }),
    ])
  }, [
    canCreate,
    canAddChild,
    canDelete,
    canViewGitHub,
    canRename,
    creating,
    loading,
    media,
    model,
    onAddChild,
    onDuplicate,
    onDelete,
    onExpand,
    onRename,
    repository,
    fluidColumn,
    locale,
    collection.editable,
    tableI18n,
  ])

  const table = useTable(
    {
      features,
      columns,
      data: displayData,
      getRowId: (entry) => entry.path,
      getSubRows: (entry) => children[entry.path],
      getRowCanExpand: (row) =>
        model.layout === 'tree' &&
        (row.original.type === 'dir' || row.original.isNode),
      // The Repo's `collection` view sorts, searches and pages (docs/DESIGN.md §5.3).
      manualSorting: true,
      manualFiltering: true,
      manualPagination: true,
      rowCount,
      enableSortingRemoval: false,
      paginateExpandedRows: false,
      autoResetExpanded: false,
      autoResetPageIndex: false,
      state: {
        globalFilter: search,
        sorting,
        pagination: { pageIndex, pageSize: COLLECTION_PAGE },
      },
      onGlobalFilterChange: (updater) =>
        onSearchChange(
          typeof updater === 'function' ? updater(search) : updater,
        ),
      onSortingChange: (updater) =>
        onSortingChange(
          typeof updater === 'function' ? updater(sorting) : updater,
        ),
      onPaginationChange: (updater) =>
        onPageChange(
          (typeof updater === 'function'
            ? updater({ pageIndex, pageSize: COLLECTION_PAGE })
            : updater
          ).pageIndex,
        ),
    },
    (state) => ({
      globalFilter: state.globalFilter,
      sorting: state.sorting,
      pagination: state.pagination,
      expanded: state.expanded,
      columnVisibility: state.columnVisibility,
    }),
  )

  const rows = table.getRowModel().rows
  const pageCount = table.getPageCount()
  const currentPage = pageIndex
  const pages = pageOptions(currentPage, pageCount)

  useEffect(() => {
    if (currentPage >= pageCount && currentPage > 0)
      onPageChange(Math.max(0, pageCount - 1))
  }, [currentPage, pageCount, onPageChange])

  return (
    <div className="space-y-4">
      <CollectionTableLayout
        model={model}
        sorting={table.state.sorting}
        onSort={(id, event) =>
          table.getColumn(id)?.getToggleSortingHandler()?.(event)
        }
      >
        <TableBody>
          {rows.length ? (
            rows.map((row) => (
              <CollectionTableRow
                key={row.id}
                cells={row.getVisibleCells()}
                expanded={row.getCanExpand() ? row.getIsExpanded() : undefined}
                model={model}
              />
            ))
          ) : !readError && !failedFolder ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                className="text-center text-muted-foreground"
                colSpan={table.getVisibleLeafColumns().length}
              >
                <UiTrans>No results.</UiTrans>
              </TableCell>
            </TableRow>
          ) : null}
          {readError ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                className="text-center text-muted-foreground"
                colSpan={table.getVisibleLeafColumns().length}
              >
                {readError.message}
              </TableCell>
            </TableRow>
          ) : null}
          {failedFolder ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                className="text-center text-muted-foreground"
                colSpan={table.getVisibleLeafColumns().length}
              >
                {_t({
                  message: `Could not load entries for ${failedFolder.path}.`,
                })}{' '}
                {failedFolder.message}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </CollectionTableLayout>

      {pageCount > 1 ? (
        <Pagination className="justify-end">
          <PaginationContent>
            <PaginationItem>
              <PaginationLink
                aria-disabled={!table.getCanPreviousPage()}
                aria-label={_t({ message: 'Go to previous page' })}
                className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                href="#"
                size="icon"
                onClick={(event) => {
                  event.preventDefault()
                  if (table.getCanPreviousPage()) table.previousPage()
                }}
              >
                <HugeiconsIcon aria-hidden="true" icon={ChevronLeft} />
              </PaginationLink>
            </PaginationItem>
            {pages.map((page, index) => (
              <Fragment key={page}>
                {index > 0 && page - pages[index - 1] > 1 ? (
                  <PaginationItem>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : null}
                <PaginationItem>
                  <PaginationLink
                    href="#"
                    isActive={page === currentPage}
                    onClick={(event) => {
                      event.preventDefault()
                      table.setPageIndex(page)
                    }}
                  >
                    {page + 1}
                  </PaginationLink>
                </PaginationItem>
              </Fragment>
            ))}
            <PaginationItem>
              <PaginationLink
                aria-disabled={!table.getCanNextPage()}
                aria-label={_t({ message: 'Go to next page' })}
                className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                href="#"
                size="icon"
                onClick={(event) => {
                  event.preventDefault()
                  if (table.getCanNextPage()) table.nextPage()
                }}
              >
                <HugeiconsIcon aria-hidden="true" icon={ChevronRight} />
              </PaginationLink>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ) : null}
    </div>
  )
}

const CollectionTableRow = memo(function CollectionRow({
  cells,
  expanded,
  model,
}: {
  cells: Cell<typeof features, CollectionItem, unknown>[]
  expanded?: boolean
  model: CollectionViewModel
}) {
  return (
    <CollectionDataRow layout={model.layout} aria-expanded={expanded}>
      {cells.map((cell) => (
        <CollectionDataCell
          type={
            cell.column.id === 'actions'
              ? 'actions'
              : model.columns.find((column) => column.path === cell.column.id)
                  ?.type
          }
          key={cell.id}
        >
          {/* Keep open menus mounted when a change of permissions or actions rebuilds the columns. */}
          {cell.column.id === 'actions' &&
          typeof cell.column.columnDef.cell === 'function' ? (
            cell.column.columnDef.cell(cell.getContext())
          ) : (
            <FlexRender cell={cell} />
          )}
        </CollectionDataCell>
      ))}
    </CollectionDataRow>
  )
})
