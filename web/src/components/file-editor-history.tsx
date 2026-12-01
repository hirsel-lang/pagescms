import { useLingui } from '@lingui/react'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { HugeiconsIcon } from '@hugeicons/react'
import { Spinner } from '#/components/ui/spinner'
import { useState } from 'react'
import History from '@hugeicons/core-free-icons/HistoryIcon'
import CircleAlert from '@hugeicons/core-free-icons/AlertCircleIcon'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Skeleton } from '#/components/ui/skeleton'
import { useRepository } from '#/features/repository/repository-context'
import { some, useDirectoryCall, type HistoryCommit } from '#/place'

/** The commits that changed `path` on the branch, read a page at a time when opened. */
export function FileEditorHistory({ path }: { path: string }) {
  const { t: _t } = useUiMessages()
  const { i18n: dateI18n } = useLingui()

  const repository = useRepository()
  const canViewGitHub = repository.canViewGitHub
  const call = useDirectoryCall('history')
  const [pages, setPages] = useState<(readonly HistoryCommit[])[]>()
  const [error, setError] = useState<unknown>(null)
  const [open, setOpen] = useState(false)
  const loading = call.busy
  const history = pages && [
    ...new Map(
      pages.flat().map((commit) => [
        commit.sha,
        {
          sha: commit.sha,
          url: commit.url,
          authorName: commit.author_name,
          authorLogin: some(commit.author_login),
          authoredAt: some(commit.authored_ms),
        },
      ]),
    ).values(),
  ]
  const hasMore = pages !== undefined && (pages.at(-1)?.length ?? 0) > 0

  async function loadHistory() {
    if (call.busy) return
    const settled = await call.run({
      repo_id: { id: BigInt(repository.repoId) },
      branch: repository.branch,
      path,
      page: pages?.length ?? 0,
    })
    if (settled.ok) {
      setError(null)
      setPages((current) => [...(current ?? []), settled.value])
    } else setError('refusal' in settled ? settled.refusal : settled.failure)
  }

  function toggle(next: boolean) {
    setOpen(next)
    if (next && pages === undefined) void loadHistory()
  }

  return (
    <DropdownMenu open={open} onOpenChange={toggle}>
      <DropdownMenuTrigger asChild>
        <Button
          aria-busy={loading}
          aria-label={_t({ message: 'Entry history' })}
          size="icon"
          type="button"
          variant="outline"
        >
          {loading ? (
            <Spinner aria-hidden="true" />
          ) : (
            <HugeiconsIcon aria-hidden="true" icon={History} />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="scrollbar-sm max-h-[min(14.25rem,var(--radix-dropdown-menu-content-available-height))] w-64 max-w-[calc(100vw-2rem)]"
      >
        {history === undefined && loading ? (
          <div role="status" aria-label={_t({ message: 'Loading history' })}>
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="flex items-center gap-3 px-1.5 py-1">
                <Skeleton className="size-6 shrink-0 rounded-full dark:bg-foreground/10" />
                <div className="min-w-0 flex-1">
                  <span className="flex h-5 items-center">
                    <Skeleton className="h-4 w-28 dark:bg-foreground/10" />
                  </span>
                  <span className="flex h-4 items-center">
                    <Skeleton className="h-3 w-36 dark:bg-foreground/10" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : history?.length ? (
          <DropdownMenuGroup aria-label={_t({ message: 'History entries' })}>
            {history.map((commit) => (
              <DropdownMenuItem asChild key={commit.sha}>
                <a
                  className="h-11 min-w-0 gap-3"
                  href={canViewGitHub ? commit.url : undefined}
                  rel="noreferrer"
                  target="_blank"
                >
                  <Avatar size="sm">
                    <AvatarImage
                      alt={_t({ message: `${commit.authorName}'s avatar` })}
                      src={
                        commit.authorLogin
                          ? `https://github.com/${commit.authorLogin}.png`
                          : undefined
                      }
                    />
                    <AvatarFallback>
                      {historyInitials(commit.authorName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate">{commit.authorName}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {commit.authoredAt
                        ? new Date(Number(commit.authoredAt)).toLocaleString(
                            dateI18n.locale,
                          )
                        : _t({ message: 'Unknown date' })}
                    </span>
                  </span>
                </a>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ) : history && !error ? (
          <DropdownMenuItem disabled className="text-muted-foreground">
            <UiTrans>No history found.</UiTrans>
          </DropdownMenuItem>
        ) : null}
        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 px-2 py-1.5 text-sm text-destructive"
          >
            <HugeiconsIcon
              icon={CircleAlert}
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span>
              {history?.length
                ? _t({
                    message:
                      'Could not refresh history. The displayed results may be out of date.',
                  })
                : _t({ message: 'Could not load history.' })}
            </span>
          </div>
        ) : null}
        {(history !== undefined && hasMore) || Boolean(error) ? (
          <DropdownMenuItem
            aria-busy={loading}
            className="justify-center"
            disabled={loading}
            onSelect={(event) => {
              event.preventDefault()
              void loadHistory()
            }}
          >
            {error
              ? _t({ message: 'Try again' })
              : _t({ message: 'Show more' })}
            {loading ? <Spinner aria-hidden="true" /> : null}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function historyInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}
