import { useLingui } from '@lingui/react'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { notifyError } from '#/lib/notifications'
import { Spinner } from '#/components/ui/spinner'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CurrentUser } from '#/lib/authentication'
import { Link, getRouteApi, useRouter } from '@tanstack/react-router'
import { formatDistanceToNow } from '#/i18n/dates'
import { Button } from '#/components/ui/button'
import { SearchInput } from '#/components/search-input'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '#/components/ui/alert-dialog'
import { TableErrorRow } from '#/components/ui/table'
import { TablePager } from '#/components/table-pager'
import { SettingsLayout } from '#/components/settings-layout'
import { adminNavigation } from '#/features/settings/settings-navigation'
import { adminColumns } from './admin-loading'
import { SignInAllowlist } from './sign-in-allowlist'
import { AdminSkeleton } from './admin-loading'
import { useLastView } from './use-last-view'
import { refusalMessage, some, useDirectoryCall } from '#/place'
import type { Frozen } from '#/place'
import { ADMIN_PAGE_SIZE } from '#/place/directory-api'
import type { AdminRepos, AdminUsers } from '#/place/directory-api'
import {
  settled,
  useAuthentication,
} from '#/features/account/directory-session'

type CacheTarget = 'all' | 'content' | 'configuration'
type PendingAction = {
  action: 'revoke-user' | 'revoke-all' | 'reset-cache'
  userId?: string
  target?: CacheTarget
  title: string
  description: string
}
const tableClass = 'scrollbar overflow-x-auto rounded-xl border bg-card'
const cellClass = 'px-4 py-3'

function isoOf(ms: bigint) {
  return new Date(Number(ms)).toISOString()
}

/** The two admin views in the shape the page renders. */
function dashboardFrom(users: Frozen<AdminUsers>, repos: Frozen<AdminRepos>) {
  return {
    users: users.users.map((user) => ({
      id: user.id.ulid,
      name: user.name,
      email: user.email.lower,
      githubLinked: user.github_linked,
      githubUsername: some(user.github_login) ?? null,
      createdAt: isoOf(user.created_ms),
    })),
    matchingUsers: Number(users.matching),
    page: Number(users.page),
    pages: Number(users.pages),
    repositories: repos.repos.map((repo) => ({
      source: 'github.com' as const,
      owner: repo.owner,
      repo: repo.name,
      collaborators: Number(repo.collaborators),
      lastOpenedAt:
        repo.last_opened_ms.tag === 'Some'
          ? isoOf(repo.last_opened_ms.value)
          : null,
    })),
    matchingRepositories: Number(repos.matching),
    repoPage: Number(repos.page),
    repoPages: Number(repos.pages),
    pageSize: ADMIN_PAGE_SIZE,
  }
}

export function AdminPage() {
  const deps = getRouteApi('/admin').useSearch()
  const auth = useAuthentication()
  const users = useLastView('admin_users', {
    search: deps.query ?? '',
    page: BigInt(deps.page ?? 1),
  })
  const repos = useLastView('admin_repos', {
    search: deps.repoQuery ?? '',
    page: BigInt(deps.repoPage ?? 1),
  })
  const refusal = users.refusal ?? repos.refusal
  if (refusal && (!users.value || !repos.value))
    throw new Error(refusalMessage(refusal))
  if (!users.value || !repos.value || !auth.user) return <AdminSkeleton />
  return (
    <AdminDashboard
      data={{
        ...dashboardFrom(users.value, repos.value),
        query: deps.query ?? '',
        repoQuery: deps.repoQuery ?? '',
        user: auth.user,
      }}
      filtering={{ query: users.stale, repoQuery: repos.stale }}
      filterError={
        users.refusal || repos.refusal
          ? { query: Boolean(users.refusal), repoQuery: Boolean(repos.refusal) }
          : null
      }
    />
  )
}

function AdminDashboard({
  data,
  filtering,
  filterError,
}: {
  data: ReturnType<typeof dashboardFrom> & {
    query: string
    repoQuery: string
    user: CurrentUser
  }
  /** A search or page whose view has not answered yet: the previous rows stay. */
  filtering: { query: boolean; repoQuery: boolean }
  /** The Directory refused the current search; the previous rows stay. */
  filterError: { query: boolean; repoQuery: boolean } | null
}) {
  const { t: _t, i18n: columnsI18n } = useUiMessages()
  const { i18n: dateI18n } = useLingui()
  const router = useRouter()
  const [query, setQuery] = useState(data.query)
  const [repoQuery, setRepoQuery] = useState(data.repoQuery)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const searchValues = useRef({ query: data.query, repoQuery: data.repoQuery })
  const [typing, setTyping] = useState({ query: false, repoQuery: false })
  useEffect(() => () => clearTimeout(searchTimer.current), [])
  useEffect(() => {
    if (!searchTimer.current) {
      setQuery(data.query)
      setRepoQuery(data.repoQuery)
      searchValues.current = { query: data.query, repoQuery: data.repoQuery }
    }
  }, [data.query, data.repoQuery])
  function filter(name: 'query' | 'repoQuery', value: string) {
    if (name === 'query') setQuery(value)
    else setRepoQuery(value)
    searchValues.current[name] = value
    setTyping((previous) => ({ ...previous, [name]: true }))
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      searchTimer.current = undefined
      setTyping({ query: false, repoQuery: false })
      applyFilter()
    }, 250)
  }
  function applyFilter() {
    const values = { ...searchValues.current }
    const next = {
      query: values.query.trim(),
      repoQuery: values.repoQuery.trim(),
      page: values.query.trim() === data.query ? data.page : 1,
      repoPage: values.repoQuery.trim() === data.repoQuery ? data.repoPage : 1,
    }
    void router.navigate({
      to: '/admin',
      hash: (previous) => previous ?? '',
      replace: true,
      resetScroll: false,
      search: {
        query: next.query || undefined,
        repoQuery: next.repoQuery || undefined,
        page: next.page > 1 ? next.page : undefined,
        repoPage: next.repoPage > 1 ? next.repoPage : undefined,
      },
    })
  }
  // A refused search is asked again by reopening the page's views.
  function retryFilter() {
    window.location.reload()
  }
  const searching = {
    query: typing.query || filtering.query,
    repoQuery: typing.repoQuery || filtering.repoQuery,
  }
  const revokeUser = useDirectoryCall('admin.revoke_user')
  const revokeAll = useDirectoryCall('admin.revoke_all')
  const resetCache = useDirectoryCall('admin.reset_cache')
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const search = {
    query: data.query || undefined,
    page: data.page > 1 ? data.page : undefined,
    repoQuery: data.repoQuery || undefined,
    repoPage: data.repoPage > 1 ? data.repoPage : undefined,
  }
  async function run(value: PendingAction) {
    setPending(null)
    setRunning(value.userId ?? value.target ?? value.action)
    try {
      let signedOut = false
      let message: string
      if (value.action === 'reset-cache') {
        const target = value.target ?? 'all'
        settled(
          await resetCache.run({
            target: {
              tag:
                target === 'all'
                  ? 'All'
                  : target === 'content'
                    ? 'Content'
                    : 'Configuration',
            },
          }),
        )
        message = _t({ message: 'Cache cleared' })
      } else if (value.action === 'revoke-all') {
        signedOut = settled(await revokeAll.run(undefined)).signed_out
        message = _t({ message: 'All sessions revoked' })
      } else {
        signedOut = settled(
          await revokeUser.run({ uid: { ulid: value.userId ?? '' } }),
        ).signed_out
        message = _t({ message: 'User sessions revoked' })
      }
      if (signedOut) {
        window.location.assign('/sign-in')
        return
      }
      const { toast } = await import('#/lib/notifications')
      toast.success(message)
    } catch (cause) {
      notifyError(cause, _t({ message: 'Admin action failed.' }), {
        account: data.user.id,
      })
    } finally {
      setRunning(null)
    }
  }
  const cacheRows = [
    {
      target: 'content' as const,
      title: _t({ message: 'Content' }),
      description: _t({ message: 'Cached files and directory listings.' }),
    },
    {
      target: 'configuration' as const,
      title: _t({ message: 'Configuration' }),
      description: _t({ message: 'Cached repository configurations.' }),
    },
  ]
  function clear(target: CacheTarget) {
    setPending({
      action: 'reset-cache',
      target,
      title:
        target === 'all'
          ? _t({ message: 'Clear all cache?' })
          : target === 'content'
            ? _t({ message: 'Clear content cache?' })
            : _t({ message: 'Clear configuration cache?' }),
      description: _t({
        message:
          'Cached data will be fetched again when needed. Repository records, collaborators, and source files are not deleted.',
      }),
    })
  }
  function navigate(next: typeof search) {
    void router.navigate({
      to: '/admin',
      hash: (previous) => previous ?? '',
      resetScroll: false,
      search: next,
    })
  }
  const repositoryRows = useMemo(
    () =>
      data.repositories.map((repo) => (
        <tr key={`${repo.source}/${repo.owner}/${repo.repo}`}>
          <td className="px-4 py-3 font-medium">
            {repo.owner}/{repo.repo}
          </td>
          <td className={cellClass}>{repo.collaborators}</td>
          <td className="px-4 py-3">
            {repo.lastOpenedAt ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <time dateTime={repo.lastOpenedAt} tabIndex={0}>
                      {formatDistanceToNow(
                        new Date(repo.lastOpenedAt),
                        {
                          addSuffix: true,
                        },
                        dateI18n.locale,
                      )}
                    </time>
                  </TooltipTrigger>
                  <TooltipContent>
                    {new Intl.DateTimeFormat(dateI18n.locale, {
                      dateStyle: 'full',
                      timeStyle: 'long',
                      timeZone: 'UTC',
                    }).format(new Date(repo.lastOpenedAt))}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : (
              '—'
            )}
          </td>
          <td className="px-4 py-0 text-right">
            {repo.source === 'github.com' ? (
              <Button asChild size="sm" variant="outline">
                <Link
                  to="/github/$owner/$repo"
                  params={{ owner: repo.owner, repo: repo.repo }}
                >
                  <UiTrans>Open</UiTrans>
                </Link>
              </Button>
            ) : null}
          </td>
        </tr>
      )),
    [data.repositories, dateI18n.locale],
  )

  return (
    <SettingsLayout
      area="Admin"
      items={adminNavigation}
      isAdmin
      user={data.user}
    >
      <SignInAllowlist />
      <section
        id="users"
        aria-label={_t({ message: 'Users' })}
        className="scroll-mt-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="admin-users-title" className="text-base font-medium">
            <UiTrans>Users</UiTrans>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              groupClassName="w-48"
              loading={searching.query}
              loadingLabel={_t({ message: 'Filtering users' })}
              maxLength={100}
              aria-label={_t({ message: 'Search users' })}
              placeholder={_t({ message: 'Search users' })}
              value={query}
              onChange={(event) => filter('query', event.target.value)}
            />
            <Button
              aria-busy={running === 'revoke-all'}
              variant="destructive"
              disabled={running !== null}
              onClick={() =>
                setPending({
                  action: 'revoke-all',
                  title: _t({ message: 'Revoke all sessions?' }),
                  description: _t({
                    message:
                      'Every user, including you, will be signed out. All integration credentials will be revoked.',
                  }),
                })
              }
            >
              <UiTrans>Revoke all sessions</UiTrans>
              {running === 'revoke-all' ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </Button>
          </div>
        </div>
        <div className={tableClass}>
          <table
            aria-busy={searching.query}
            className="w-full text-left text-sm"
          >
            <thead className="border-b text-muted-foreground">
              <tr>
                {adminColumns.users.map((label) => (
                  <th
                    key={typeof label === 'string' ? label : label.id}
                    className="px-4 py-3 font-medium"
                  >
                    {typeof label === 'string' ? label : columnsI18n._(label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {!data.users.length && !filterError?.query ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-3 text-center text-muted-foreground"
                  >
                    <UiTrans>No users found.</UiTrans>
                  </td>
                </tr>
              ) : null}
              {data.users.map((user) => (
                <tr key={user.id}>
                  <td className="max-w-48 truncate px-4 py-3 font-medium">
                    {user.name}
                  </td>
                  <td className="max-w-64 truncate px-4 py-3">{user.email}</td>
                  <td className="px-4 py-3">
                    {user.githubLinked && user.githubUsername
                      ? `@${user.githubUsername}`
                      : '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {new Date(user.createdAt).toLocaleDateString(
                      dateI18n.locale,
                      { timeZone: 'UTC' },
                    )}
                  </td>
                  <td className="px-4 py-0 text-right">
                    <Button
                      aria-busy={running === user.id}
                      size="sm"
                      variant="destructive"
                      disabled={running !== null}
                      onClick={() =>
                        setPending({
                          action: 'revoke-user',
                          userId: user.id,
                          title: _t({
                            message: `Revoke sessions for ${user.name}?`,
                          }),
                          description: _t({
                            message:
                              'This user will be signed out of every session and their integration credentials will be revoked. They can sign in again.',
                          }),
                        })
                      }
                    >
                      <UiTrans>Revoke sessions</UiTrans>
                      {running === user.id ? (
                        <Spinner aria-hidden="true" data-icon="inline-end" />
                      ) : null}
                    </Button>
                  </td>
                </tr>
              ))}
              {filterError?.query ? (
                <TableErrorRow
                  colSpan={5}
                  message={_t({
                    message:
                      'Could not filter results. Previous results are still shown.',
                  })}
                  onRetry={retryFilter}
                  retrying={searching.query}
                />
              ) : null}
            </tbody>
          </table>
        </div>
        <TablePager
          labelId="admin-users-title"
          total={data.matchingUsers}
          shown={data.users.length}
          pageSize={data.pageSize}
          page={data.page}
          pages={data.pages}
          onPage={(page) =>
            navigate({ ...search, page: page > 1 ? page : undefined })
          }
        />
      </section>
      <section
        id="repositories"
        aria-label={_t({ message: 'Repositories' })}
        className="scroll-mt-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="admin-repositories-title" className="text-base font-medium">
            <UiTrans>Repositories</UiTrans>
          </h2>
          <SearchInput
            groupClassName="w-48"
            loading={searching.repoQuery}
            loadingLabel={_t({ message: 'Filtering repositories' })}
            maxLength={100}
            aria-label={_t({ message: 'Search repositories' })}
            placeholder={_t({ message: 'Search repositories' })}
            value={repoQuery}
            onChange={(event) => filter('repoQuery', event.target.value)}
          />
        </div>
        <div className={tableClass}>
          <table
            aria-busy={searching.repoQuery}
            className="w-full text-left text-sm"
          >
            <thead className="border-b text-muted-foreground">
              <tr>
                {adminColumns.repositories.map((label) => (
                  <th
                    key={typeof label === 'string' ? label : label.id}
                    className="px-4 py-3 font-medium"
                  >
                    {typeof label === 'string' ? label : columnsI18n._(label)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {!data.repositories.length && !filterError?.repoQuery ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-3 text-center text-muted-foreground"
                  >
                    {data.repoQuery
                      ? _t({ message: 'No repositories found.' })
                      : _t({
                          message: 'No repositories have been opened yet.',
                        })}
                  </td>
                </tr>
              ) : null}
              {repositoryRows}
              {filterError?.repoQuery ? (
                <TableErrorRow
                  colSpan={4}
                  message={_t({
                    message:
                      'Could not filter results. Previous results are still shown.',
                  })}
                  onRetry={retryFilter}
                  retrying={searching.repoQuery}
                />
              ) : null}
            </tbody>
          </table>
        </div>
        <TablePager
          labelId="admin-repositories-title"
          total={data.matchingRepositories}
          shown={data.repositories.length}
          pageSize={data.pageSize}
          page={data.repoPage}
          pages={data.repoPages}
          onPage={(repoPage) =>
            navigate({
              ...search,
              repoPage: repoPage > 1 ? repoPage : undefined,
            })
          }
        />
      </section>
      <section
        id="cache"
        aria-label={_t({ message: 'Cache' })}
        className="scroll-mt-6 space-y-3"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-medium">
            <UiTrans>Cache</UiTrans>
          </h2>
          <Button
            aria-busy={running === 'all'}
            variant="destructive"
            disabled={running !== null}
            onClick={() => clear('all')}
          >
            <UiTrans>Clear all</UiTrans>
            {running === 'all' ? (
              <Spinner aria-hidden="true" data-icon="inline-end" />
            ) : null}
          </Button>
        </div>
        <div className="divide-y rounded-xl border bg-card px-4">
          {cacheRows.map((row) => (
            <div
              key={row.target}
              className="flex items-center justify-between gap-4 py-4"
            >
              <div>
                <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {row.title}
                </h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {row.description}
                </p>
              </div>
              <Button
                aria-busy={running === row.target}
                variant="destructive"
                disabled={running !== null}
                onClick={() => clear(row.target)}
              >
                <UiTrans>Clear</UiTrans>
                {running === row.target ? (
                  <Spinner aria-hidden="true" data-icon="inline-end" />
                ) : null}
              </Button>
            </div>
          ))}
        </div>
      </section>
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <UiTrans>Cancel</UiTrans>
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => pending && void run(pending)}
            >
              <UiTrans>Confirm</UiTrans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsLayout>
  )
}
export { AdminSkeleton }
