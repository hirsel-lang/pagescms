import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { useEffect, useState } from 'react'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { Collapsible, CollapsibleContent } from '#/components/ui/collapsible'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { CacheFilesTrigger } from './cache-files-trigger'
import { SearchInput } from '#/components/search-input'
import { some, useRepoView } from '#/place'
import { useRepository } from '#/features/repository/repository-context'
import { useHeldView } from '#/features/repository/use-held-view'

export const CACHE_FILES_PAGE = 20

export function CacheFiles() {
  const { t: _t } = useUiMessages()
  const [open, setOpen] = useState(false)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="mb-4">
      <CacheFilesTrigger />
      <CollapsibleContent className="space-y-3 pt-4">
        {open ? (
          <CacheFilesList label={_t({ message: 'Cached files' })} />
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  )
}

function CacheFilesList({ label }: { label: string }) {
  const { t: _t } = useUiMessages()

  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 250)
    return () => clearTimeout(timeout)
  }, [search])
  const { branch } = useRepository()
  const view = useHeldView(
    useRepoView('cache_status', {
      branch,
      search: debouncedSearch,
      page,
      size: CACHE_FILES_PAGE,
    }),
  )
  const data = view.value && {
    files: view.value.items.map((file) => ({
      path: file.path,
      sha: file.sha.hex,
      commitSha: some(file.commit_sha)?.hex ?? null,
    })),
    hasMore: BigInt((page + 1) * CACHE_FILES_PAGE) < view.value.total,
  }
  const pending = !view.value && !view.refusal
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchInput
          aria-label={_t({ message: 'Filter cached files' })}
          placeholder={_t({ message: 'Filter cached files…' })}
          value={search}
          disabled={pending}
          loading={
            data !== undefined && (view.fetching || debouncedSearch !== search)
          }
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(0)
          }}
        />
        <nav
          aria-label={_t({ message: 'Cached files pagination' })}
          className="flex gap-2"
        >
          <Button
            variant="outline"
            disabled={page === 0 || view.fetching}
            onClick={() => setPage(page - 1)}
          >
            <UiTrans>Previous</UiTrans>
          </Button>
          <Button
            variant="outline"
            disabled={!data?.hasMore || view.fetching}
            onClick={() => setPage(page + 1)}
          >
            <UiTrans>Next</UiTrans>
          </Button>
        </nav>
      </div>
      <div className="rounded-xl border">
        <Table
          aria-label={label}
          aria-busy={view.fetching}
          className="min-w-[34rem] table-fixed"
          containerClassName="scrollbar scrollbar-sm"
        >
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>
                <UiTrans>Path</UiTrans>
              </TableHead>
              <TableHead className="w-32 whitespace-normal">
                <UiTrans>File SHA</UiTrans>
              </TableHead>
              <TableHead className="w-44 whitespace-normal">
                <UiTrans>Last change commit</UiTrans>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pending ? (
              Array.from({ length: 10 }, (_, row) => (
                <TableRow key={row} className="h-10 hover:bg-transparent">
                  <TableCell>
                    <Skeleton className="h-4 w-3/4" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-16" />
                  </TableCell>
                </TableRow>
              ))
            ) : data?.files.length ? (
              data.files.map((file) => (
                <TableRow className="h-10" key={file.path}>
                  <TableCell>
                    <span className="block truncate" title={file.path}>
                      {file.path}
                    </span>
                  </TableCell>
                  <TableCell>
                    <code title={file.sha ?? undefined}>
                      {file.sha?.slice(0, 7) ?? '—'}
                    </code>
                  </TableCell>
                  <TableCell>
                    <code title={file.commitSha ?? undefined}>
                      {file.commitSha?.slice(0, 7) ?? '—'}
                    </code>
                  </TableCell>
                </TableRow>
              ))
            ) : !view.refusal ? (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="text-center text-muted-foreground"
                >
                  <UiTrans>No cached files.</UiTrans>
                </TableCell>
              </TableRow>
            ) : null}
            {view.refusal ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="text-center text-destructive">
                  {data
                    ? _t({
                        message:
                          'Could not refresh cached files. The displayed results may be out of date.',
                      })
                    : _t({ message: 'Could not load cached files.' })}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
