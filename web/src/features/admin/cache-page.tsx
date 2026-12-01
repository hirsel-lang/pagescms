import { plural } from '@lingui/core/macro'
import { useLingui } from '@lingui/react'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { LoadError } from '#/components/operation-error'
import { HugeiconsIcon } from '@hugeicons/react'
import { Spinner } from '#/components/ui/spinner'
import Trash2 from '@hugeicons/core-free-icons/Delete02Icon'
import { useState } from 'react'
import { formatDistanceToNow } from '#/i18n/dates'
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
import { Badge } from '#/components/ui/badge'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { some, useRepoView, type CacheScope } from '#/place'
import { useRepository } from '#/features/repository/repository-context'
import { useRepoOperation } from '#/features/repository/use-repo-operation'
import { useHeldView } from '#/features/repository/use-held-view'
import { CacheSkeleton } from './cache-skeleton'
import { cacheDescriptions } from './cache-copy'
import { CACHE_FILES_PAGE, CacheFiles } from './cache-files'
import { RepositoryAdminPage } from './repository-admin-page'

type CacheAction = 'clear-content' | 'clear-configuration' | 'clear-all'
type Confirmation = { action: CacheAction; title: string; description: string }

const cacheScopes: Record<CacheAction, CacheScope> = {
  'clear-content': { tag: 'Content' },
  'clear-configuration': { tag: 'Configuration' },
  'clear-all': { tag: 'All' },
}

export function CachePage() {
  const { t: _t, i18n: cacheI18n } = useUiMessages()
  const { i18n: dateI18n } = useLingui()

  const { branch } = useRepository()
  const status = useHeldView(
    useRepoView('cache_status', {
      branch,
      search: '',
      page: 0,
      size: CACHE_FILES_PAGE,
    }),
  )
  const operation = useRepoOperation('cache.refresh')
  const [runningAction, setRunningAction] = useState<CacheAction | null>(null)
  const running = operation.busy ? (runningAction ?? 'clear-all') : null
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  async function run(action: CacheAction) {
    if (operation.busy) return
    setRunningAction(action)
    try {
      await operation.run(
        { branch, scope: cacheScopes[action] },
        {
          failureMessage: _t({ message: 'Could not update the cache.' }),
          successMessage: _t({ message: 'Cache cleared.' }),
        },
      )
    } catch {
      // The operation reports this failure.
    } finally {
      setRunningAction(null)
    }
  }
  const image = status.value
  if (!image)
    return status.refusal ? (
      <RepositoryAdminPage title={_t({ message: 'Cache' })}>
        <LoadError
          error={status.refusal}
          message={_t({ message: 'Could not load cache status.' })}
        />
      </RepositoryAdminPage>
    ) : (
      <CacheSkeleton />
    )
  const checked = some(image.configuration)
  const data = {
    fileCount: Number(image.files),
    directoryCount: Number(image.directories),
    configuration: checked
      ? {
          sha: checked.sha.hex,
          lastCheckedAt: new Date(Number(checked.checked_ms)).toISOString(),
        }
      : null,
  }
  const rows: Array<{
    key: 'content' | 'configuration'
    title: string
    description: string
    status: string
    counts?: string[]
    checkedAt?: string
    clear: CacheAction
    empty: boolean
  }> = [
    {
      key: 'content',
      title: _t({ message: 'Content' }),
      description: cacheI18n._(cacheDescriptions.Content),
      status: '',
      counts: [
        _t({
          message: plural(data.fileCount, { one: '# file', other: '# files' }),
        }),
        _t({
          message: plural(data.directoryCount, {
            one: '# directory',
            other: '# directories',
          }),
        }),
      ],
      empty: data.fileCount === 0 && data.directoryCount === 0,
      clear: 'clear-content',
    },
    {
      key: 'configuration',
      title: _t({ message: 'Configuration' }),
      description: cacheI18n._(cacheDescriptions.Configuration),
      status: data.configuration
        ? _t({
            message: `Last checked ${formatDistanceToNow(new Date(data.configuration.lastCheckedAt), { addSuffix: true }, dateI18n.locale)}`,
          })
        : _t({ message: 'Not cached' }),
      checkedAt: data.configuration?.lastCheckedAt,
      empty: data.configuration === null,
      clear: 'clear-configuration',
    },
  ]
  const sha = data.configuration?.sha.slice(0, 7)
  return (
    <RepositoryAdminPage
      title={_t({ message: 'Cache' })}
      actions={
        <Button
          aria-label={_t({ message: 'Clear all' })}
          className="max-md:size-8 max-md:p-0 max-md:has-data-[icon=inline-start]:pl-0 max-md:has-data-[icon=inline-end]:pr-0"
          aria-busy={running === 'clear-all'}
          variant="destructive"
          disabled={running !== null || rows.every((row) => row.empty)}
          onClick={() =>
            setConfirmation({
              action: 'clear-all',
              title: _t({ message: 'Clear all cached data?' }),
              description: _t({
                message:
                  'Content and configuration for this branch will be fetched again when next needed.',
              }),
            })
          }
        >
          <HugeiconsIcon
            aria-hidden="true"
            icon={Trash2}
            className={running === 'clear-all' ? 'hidden' : 'md:hidden'}
          />
          <span className="hidden md:inline">
            <UiTrans>Clear all</UiTrans>
          </span>
          {running === 'clear-all' ? (
            <Spinner aria-hidden="true" data-icon="inline-end" />
          ) : null}
        </Button>
      }
    >
      <LoadError
        error={status.refusal}
        message={_t({ message: 'Could not refresh cache status.' })}
        stale
      />
      <div className="divide-y rounded-xl border bg-card px-4">
        {rows.map((row) => (
          <div key={row.title}>
            <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-medium">{row.title}</h3>
                  {row.counts ? (
                    row.counts.map((value) => (
                      <Badge
                        key={value}
                        variant="secondary"
                        className="text-muted-foreground"
                      >
                        {value}
                      </Badge>
                    ))
                  ) : row.checkedAt ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant="secondary"
                            className="max-w-full whitespace-normal text-muted-foreground"
                            tabIndex={0}
                          >
                            {row.status}
                            {row.key === 'configuration' &&
                            data.configuration?.sha ? (
                              <span title={data.configuration.sha}>
                                {' '}
                                <UiTrans>(SHA: {sha})</UiTrans>
                              </span>
                            ) : null}
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent>
                          {new Intl.DateTimeFormat(dateI18n.locale, {
                            dateStyle: 'full',
                            timeStyle: 'long',
                            timeZone: 'UTC',
                          }).format(new Date(row.checkedAt))}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : (
                    <Badge
                      variant="secondary"
                      className="max-w-full whitespace-normal text-muted-foreground"
                    >
                      {row.status}
                      {row.key === 'configuration' &&
                      data.configuration?.sha ? (
                        <span title={data.configuration.sha}>
                          {' '}
                          <UiTrans>(SHA: {sha})</UiTrans>
                        </span>
                      ) : null}
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {row.description}
                </p>
              </div>
              <Button
                aria-busy={running === row.clear}
                variant="destructive"
                aria-label={_t({
                  message: `Clear ${row.title.toLowerCase()} cache`,
                })}
                disabled={running !== null || row.empty}
                onClick={() =>
                  setConfirmation({
                    action: row.clear,
                    title: _t({
                      message: `Clear ${row.title.toLowerCase()} cache?`,
                    }),
                    description: row.description,
                  })
                }
              >
                <UiTrans>Clear</UiTrans>
                {running === row.clear ? (
                  <Spinner aria-hidden="true" data-icon="inline-end" />
                ) : null}
              </Button>
            </div>
            {row.key === 'content' ? <CacheFiles /> : null}
          </div>
        ))}
      </div>
      <AlertDialog
        open={confirmation !== null}
        onOpenChange={(open) => !open && setConfirmation(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <UiTrans>Cancel</UiTrans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const action = confirmation?.action
                setConfirmation(null)
                if (action) void run(action)
              }}
            >
              <UiTrans>Clear</UiTrans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </RepositoryAdminPage>
  )
}
