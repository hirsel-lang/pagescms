import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { Skeleton } from '#/components/ui/skeleton'
import { LoadError } from '#/components/operation-error'
import type { CurrentUser } from '#/lib/authentication'
import { HugeiconsIcon } from '@hugeicons/react'
import { Spinner } from '#/components/ui/spinner'
import { useId, useState } from 'react'
import ArrowUpRight from '@hugeicons/core-free-icons/ArrowUpRight01Icon'
import Ellipsis from '@hugeicons/core-free-icons/EllipsisIcon'

import { notifyError } from '#/lib/notifications'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { SettingsLayout } from '#/components/settings-layout'
import { accountNavigation } from './settings-navigation'
import { ProfileSettings } from '#/features/account/profile-settings'
import { DeleteAccount } from '#/features/account/delete-account'
import { ContentEditingPreferences } from '#/features/account/content-editing-preferences'
import { settingsRowClassName } from '#/components/settings-row'
import { TableCell, TableRow } from '#/components/ui/table'
import {
  AccountAccessTable,
  accountAccessCellClassName,
} from './account-access-table'
import {
  refusalMessage,
  signIn,
  some,
  useDirectoryCall,
  useDirectoryView,
} from '#/place'
import type { Frozen } from '#/place'
import type { AccountSettings as AccountSettingsView } from '#/place/directory-api'
import {
  DirectoryCallError,
  settled,
  useAuthentication,
} from '#/features/account/directory-session'
import { repositoryAccountFrom } from '#/features/dashboard/repository-account'
import { UserSettingsSkeleton } from './user-settings-skeleton'
import { SharedProjects } from './shared-projects'

/** The `account_settings` view in the shape the page renders. */
function settingsFrom(view: Frozen<AccountSettingsView>) {
  return {
    githubConnected: view.github_connected,
    githubAvailable: view.github_available,
    githubAppInstallAvailable: view.app_install_available,
    githubManageUrl: some(view.github_manage_url),
    accounts: view.accounts.map(repositoryAccountFrom),
    shared: view.shared,
  }
}

export function UserSettings() {
  const view = useDirectoryView('account_settings', undefined)
  const auth = useAuthentication()
  const user = auth.user
  const error =
    view.status === 'refused'
      ? new DirectoryCallError(refusalMessage(view.refusal), view.refusal)
      : undefined
  if (!user) return <UserSettingsSkeleton error={error} />
  return (
    <AccountSettings
      key={user.id}
      user={user}
      data={view.status === 'ready' ? settingsFrom(view.value) : undefined}
      isAdmin={auth.isAdmin}
      error={error}
    />
  )
}

function AccountSettings({
  data,
  user,
  isAdmin,
  error,
}: {
  data?: ReturnType<typeof settingsFrom>
  user: CurrentUser
  isAdmin: boolean
  error: unknown
}) {
  const { t: _t } = useUiMessages()

  const unlink = useDirectoryCall('account.unlink')
  const installationAccountId = useId()
  const [connecting, setConnecting] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)

  async function connectGithub() {
    setConnecting(true)
    try {
      const result = await signIn.social({
        provider: 'github',
        callbackURL: '/settings#security',
        errorCallbackURL: '/settings#security',
        disableRedirect: true,
      })
      if (result.error) throw result.error
      if (!result.data.url) throw new Error('OAuth authorization URL missing')
      window.location.assign(result.data.url)
    } catch {
      notifyError(
        null,
        _t({ message: 'GitHub connection is temporarily unavailable.' }),
        {
          account: user.id,
        },
      )
      setConnecting(false)
    }
  }

  async function disconnectGithub() {
    if (!window.confirm(_t({ message: 'Disconnect your GitHub account?' })))
      return
    setDisconnecting(true)
    try {
      settled(await unlink.run({ provider: { tag: 'GitHub' } }))
      const { toast } = await import('#/lib/notifications')
      toast.success(_t({ message: 'GitHub account disconnected' }))
    } catch (cause) {
      notifyError(
        cause,
        _t({ message: 'Could not disconnect the GitHub account.' }),
        {
          account: user.id,
        },
      )
    } finally {
      setDisconnecting(false)
    }
  }

  return (
    <SettingsLayout
      area="Account"
      items={accountNavigation.filter(
        (item) => item.id !== 'installations' || data?.githubConnected === true,
      )}
      isAdmin={isAdmin}
      user={user}
    >
      <LoadError
        error={error}
        message={_t({ message: 'Could not load account settings' })}
        stale={Boolean(data)}
      />
      <div id="profile" className="scroll-mt-6">
        <ProfileSettings user={user} />
      </div>

      <section id="security" className="scroll-mt-6 space-y-3">
        <div className={sectionHeaderClassName}>
          <h2 className="text-base font-medium">
            <UiTrans>Sign-in methods</UiTrans>
          </h2>
        </div>
        <div className="overflow-hidden rounded-xl border bg-card px-4">
          <ul>
            <li className={rowClassName}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  <UiTrans>Email</UiTrans>
                </p>
                <p className="mt-0.5 truncate text-muted-foreground">
                  {user.email}
                </p>
              </div>
            </li>
            <li className={rowClassName}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">GitHub</p>
                <p className="mt-0.5 truncate text-muted-foreground">
                  {!data ? (
                    error ? (
                      _t({ message: 'Unavailable' })
                    ) : (
                      <Skeleton className="h-5 w-48 max-w-full" />
                    )
                  ) : data.githubConnected ? (
                    user.githubUsername ? (
                      `@${user.githubUsername}`
                    ) : (
                      _t({ message: 'Connected' })
                    )
                  ) : (
                    _t({
                      message: 'Connect to access your GitHub repositories.',
                    })
                  )}
                </p>
              </div>
              {!data ? (
                <Button
                  size="icon-sm"
                  variant="outline"
                  disabled
                  aria-label={_t({ message: 'GitHub connection actions' })}
                >
                  <HugeiconsIcon aria-hidden="true" icon={Ellipsis} />
                </Button>
              ) : data.githubConnected ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      aria-busy={disconnecting}
                      aria-label={_t({
                        message: 'GitHub connection actions',
                      })}
                      className="ml-auto"
                      disabled={disconnecting}
                      size="icon-sm"
                      variant="outline"
                    >
                      {disconnecting ? (
                        <Spinner aria-hidden="true" />
                      ) : (
                        <HugeiconsIcon aria-hidden="true" icon={Ellipsis} />
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-max min-w-32 max-w-[calc(100vw-2rem)]"
                  >
                    {data.githubManageUrl ? (
                      <DropdownMenuItem asChild>
                        <a
                          href={data.githubManageUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <UiTrans>Manage</UiTrans>
                        </a>
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => void disconnectGithub()}
                    >
                      <UiTrans>Disconnect</UiTrans>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : data.githubAvailable ? (
                <Button
                  aria-busy={connecting}
                  className="ml-auto"
                  disabled={connecting}
                  size="xs"
                  variant="outline"
                  onClick={() => void connectGithub()}
                >
                  <UiTrans>Connect</UiTrans>
                  {connecting ? (
                    <Spinner aria-hidden="true" data-icon="inline-end" />
                  ) : null}
                </Button>
              ) : (
                <span className="ml-auto text-muted-foreground">
                  <UiTrans>Unavailable</UiTrans>
                </span>
              )}
            </li>
          </ul>
        </div>
      </section>

      <div id="preferences" className="scroll-mt-6">
        <ContentEditingPreferences />
      </div>

      {data?.githubConnected ? (
        <section id="installations" className="scroll-mt-6 space-y-3">
          <div className={sectionHeaderClassName}>
            <h2 id="installations-title" className="text-base font-medium">
              <UiTrans>Installations</UiTrans>
            </h2>
            {data.githubAppInstallAvailable ? (
              <Button asChild variant="outline">
                <a
                  href="/api/github-app/install"
                  target="_blank"
                  rel="noreferrer"
                >
                  <UiTrans>Install on another account</UiTrans>
                  <HugeiconsIcon
                    aria-hidden="true"
                    icon={ArrowUpRight}
                    className="opacity-50"
                    data-icon="inline-end"
                  />
                </a>
              </Button>
            ) : null}
          </div>
          <AccountAccessTable
            labelId="installations-title"
            detail={<UiTrans>Type</UiTrans>}
            rows={data.accounts}
          >
            {(accounts) =>
              accounts.length ? (
                accounts.map((account) => {
                  const accountNameId = `${installationAccountId}-${account.installationId}`
                  const type =
                    account.type === 'org'
                      ? _t({ message: 'Organization' })
                      : _t({ message: 'Personal' })
                  return (
                    <TableRow
                      key={`${account.login}:${account.installationId}`}
                    >
                      <TableCell className={accountAccessCellClassName}>
                        <div className="flex min-w-0 items-center gap-2">
                          <img
                            alt=""
                            className="size-5 shrink-0 rounded"
                            height="20"
                            loading="lazy"
                            src={`https://github.com/${encodeURIComponent(account.login)}.png?size=48`}
                            width="20"
                          />
                          <span
                            id={accountNameId}
                            className="truncate font-medium"
                            title={account.login}
                          >
                            {account.login}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell
                        className={`${accountAccessCellClassName} truncate`}
                        title={type}
                      >
                        {type}
                      </TableCell>
                      <TableCell
                        className={`${accountAccessCellClassName} text-right`}
                      >
                        <Button
                          asChild
                          className="max-w-full"
                          size="xs"
                          variant="outline"
                        >
                          <a
                            aria-describedby={accountNameId}
                            href={installationUrl(account)}
                            rel="noreferrer"
                            target="_blank"
                          >
                            <span className="truncate">
                              <UiTrans>Manage</UiTrans>
                            </span>
                            <HugeiconsIcon
                              aria-hidden="true"
                              icon={ArrowUpRight}
                              className="opacity-50"
                              data-icon="inline-end"
                            />
                          </a>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              ) : (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={3}
                    className="text-center text-muted-foreground"
                  >
                    <UiTrans>No GitHub App installations found.</UiTrans>
                  </TableCell>
                </TableRow>
              )
            }
          </AccountAccessTable>
        </section>
      ) : null}
      <SharedProjects user={user} projects={data?.shared} error={error} />
      <div id="delete-account" className="scroll-mt-6">
        <DeleteAccount user={user} />
      </div>
    </SettingsLayout>
  )
}

const rowClassName = `${settingsRowClassName} border-b py-4 text-sm last:border-b-0`

const sectionHeaderClassName =
  'flex min-h-7 flex-wrap items-center justify-between gap-3'

function installationUrl(account: {
  type: 'org' | 'user'
  login: string
  installationId: number
}) {
  return account.type === 'org'
    ? `https://github.com/organizations/${encodeURIComponent(account.login)}/settings/installations/${account.installationId}`
    : `https://github.com/settings/installations/${account.installationId}`
}
