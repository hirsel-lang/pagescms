import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { useId, useRef, useState } from 'react'
import { useDirectoryCall } from '#/place'
import type { Frozen } from '#/place'
import type { SharedProject } from '#/place/directory-api'
import { settled } from '#/features/account/directory-session'
import type { CurrentUser } from '#/lib/authentication'
import { LoadError } from '#/components/operation-error'
import { TableCell, TableErrorRow, TableRow } from '#/components/ui/table'
import {
  AccountAccessTable,
  accountAccessCellClassName,
} from './account-access-table'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#/components/ui/alert-dialog'
import { Button } from '#/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { forgetRecentRepository } from '#/features/dashboard/recent-repositories'
import { notifyError } from '#/lib/notifications'

/** The repositories the user reaches through an invitation (`account_settings.shared`). */
export function SharedProjects({
  user,
  projects,
  error,
}: {
  /** Absent while the page loads (the settings skeleton). */
  user?: CurrentUser
  projects?: readonly Frozen<SharedProject>[]
  error?: unknown
}) {
  const { t: _t } = useUiMessages()
  const heading = useRef<HTMLHeadingElement>(null)
  const loadError = _t({ message: 'Could not load shared projects.' })

  return (
    <section id="shared-projects" className="scroll-mt-6 space-y-3">
      <h2
        id="shared-projects-title"
        ref={heading}
        tabIndex={-1}
        className="flex min-h-8 items-center text-base font-medium"
      >
        <UiTrans>Shared projects</UiTrans>
      </h2>
      <LoadError
        error={projects?.length ? error : null}
        message={loadError}
        stale
      />
      <AccountAccessTable
        labelId="shared-projects-title"
        detail={<UiTrans>Repository</UiTrans>}
        rows={user ? (projects ?? []) : []}
      >
        {(visibleProjects) =>
          !user || (projects === undefined && !error) ? (
            <TableRow aria-busy="true" className="hover:bg-transparent">
              <TableCell className={accountAccessCellClassName}>
                <div
                  className="flex items-center gap-2"
                  role="status"
                  aria-label={_t({ message: 'Loading shared projects' })}
                >
                  <Skeleton className="size-5 shrink-0 rounded" />
                  <Skeleton className="h-4 w-24 max-w-full" />
                </div>
              </TableCell>
              <TableCell className={accountAccessCellClassName}>
                <Skeleton className="h-4 w-24 max-w-full" />
              </TableCell>
              <TableCell className={accountAccessCellClassName}>
                <Skeleton className="ml-auto h-6 w-12" />
              </TableCell>
            </TableRow>
          ) : user && visibleProjects.length ? (
            visibleProjects.map((project) => (
              <SharedProjectRow
                key={String(project.repo_id.id)}
                user={user}
                project={project}
                focusHeading={() => heading.current?.focus()}
              />
            ))
          ) : error ? (
            <TableErrorRow
              colSpan={3}
              message={loadError}
              onRetry={() => window.location.reload()}
            />
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={3}
                className="text-center text-muted-foreground"
              >
                <UiTrans>No shared projects.</UiTrans>
              </TableCell>
            </TableRow>
          )
        }
      </AccountAccessTable>
    </section>
  )
}

function SharedProjectRow({
  user,
  project,
  focusHeading,
}: {
  user: CurrentUser
  project: Frozen<SharedProject>
  focusHeading: () => void
}) {
  const { t: _t } = useUiMessages()
  const [open, setOpen] = useState(false)
  const left = useRef(false)
  const nameId = useId()
  const name = `${project.owner}/${project.name}`
  const remove = useDirectoryCall('collab.remove')
  // Leaving is removing oneself; the `account_settings` view then drops the row.
  async function leave() {
    try {
      settled(
        await remove.run({
          repo_id: project.repo_id,
          email: { lower: user.email.toLowerCase() },
        }),
      )
      left.current = true
      setOpen(false)
      forgetRecentRepository(user.id, String(project.repo_id.id))
    } catch (error) {
      notifyError(error, _t({ message: 'Could not leave the project.' }), {
        account: user.id,
      })
    }
  }

  return (
    <TableRow>
      <TableCell className={accountAccessCellClassName}>
        <div className="flex min-w-0 items-center gap-2">
          <Avatar aria-hidden="true" shape="squircle" className="size-5">
            <AvatarImage
              alt=""
              src={`https://github.com/${encodeURIComponent(project.owner)}.png?size=48`}
            />
            <AvatarFallback className="text-[10px]">
              {project.owner.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span
            id={`${nameId}-owner`}
            className="truncate font-medium"
            title={project.owner}
          >
            {project.owner}
          </span>
        </div>
      </TableCell>
      <TableCell
        id={`${nameId}-repo`}
        className={`${accountAccessCellClassName} truncate`}
        title={name}
      >
        {project.name}
      </TableCell>
      <TableCell className={`${accountAccessCellClassName} text-right`}>
        <AlertDialog
          open={open}
          onOpenChange={(value) => {
            if (!remove.busy) setOpen(value)
          }}
        >
          <AlertDialogTrigger asChild>
            <Button
              aria-describedby={`${nameId}-owner ${nameId}-repo`}
              className="max-w-full"
              size="xs"
              variant="outline"
            >
              <span className="truncate">
                <UiTrans>Leave</UiTrans>
              </span>
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              if (!left.current) return
              event.preventDefault()
              focusHeading()
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle className="break-all">
                <UiTrans>Leave {name}?</UiTrans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <UiTrans>
                  Leaving removes your collaborator access. You’ll need a new
                  invitation to rejoin.
                </UiTrans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={remove.busy}>
                <UiTrans>Cancel</UiTrans>
              </AlertDialogCancel>
              <Button
                type="button"
                variant="destructive"
                disabled={remove.busy}
                aria-busy={remove.busy}
                onClick={() => void leave()}
              >
                <UiTrans>Leave project</UiTrans>
                {remove.busy ? <Spinner data-icon="inline-end" /> : null}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </TableCell>
    </TableRow>
  )
}
