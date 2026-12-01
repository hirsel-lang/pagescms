import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { HugeiconsIcon } from '@hugeicons/react'
import { Spinner } from '#/components/ui/spinner'
import { CollaboratorInviteInput } from '#/components/collaborator-invite-input'
import { CollaboratorIdentity } from '#/components/collaborator-identity'
import { CollaboratorStatus } from '#/features/collaborators/collaborator-status'
import {
  collaboratorInviteFieldError,
  parseCollaboratorEmails,
} from '#/lib/collaborator-invites'
import { SearchInput } from '#/components/search-input'
import { useEffect, useMemo, useRef, useState } from 'react'
import UserPlus from '@hugeicons/core-free-icons/UserPlusIcon'
import Trash2 from '@hugeicons/core-free-icons/Delete02Icon'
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
  Table,
  TableBody,
  TableCell,
  TableErrorRow,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { notifyError, toast } from '#/lib/notifications'
import {
  some,
  useDirectoryCall,
  useRepoView,
  type Frozen,
  type InviteState,
  type Role,
} from '#/place'
import { settled } from '#/features/account/directory-session'
import { useRepository } from '#/features/repository/repository-context'
import { CollaboratorsSkeleton } from './collaborators-skeleton'
import { RepositoryAdminPage } from './repository-admin-page'

// The repository's collaborators are the Repo's `collaborators` view; invitations and removals
// are Directory ops (docs/DESIGN.md §3.5). The view re-runs once an op reaches the Repo, so the
// rows an op added or removed are overlaid until the view shows them.
export function CollaboratorsPage() {
  const { t: _t } = useUiMessages()
  const { repoId } = useRepository()
  const view = useRepoView('collaborators', undefined)
  const listed = view.status === 'ready' ? view.value : undefined
  const readError = view.status === 'refused' || view.status === 'ended'
  const [added, setAdded] = useState<string[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  useEffect(() => {
    setAdded([])
    setRemoved([])
  }, [listed])
  const collaborators = useMemo(() => {
    const rows: {
      email: string
      name: string | null
      image: string | null
      state: Frozen<InviteState>
      role?: Frozen<Role>
    }[] = (listed ?? []).map((person) => ({
      email: person.email.lower,
      name: some(person.name) ?? null,
      image: some(person.image) ?? null,
      state: person.state,
      role: person.role,
    }))
    for (const email of added)
      if (!rows.some((person) => person.email === email))
        rows.push({ email, name: null, image: null, state: { tag: 'Invited' } })
    return rows.filter((person) => !removed.includes(person.email))
  }, [listed, added, removed])
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const visibleCollaborators = collaborators.filter((collaborator) =>
    [
      collaborator.name,
      collaborator.email,
      collaborator.state.tag === 'Joined' ? 'Active' : 'Invitation pending',
    ]
      .join(' ')
      .toLowerCase()
      .includes(query),
  )
  const [inviteOpen, setInviteOpen] = useState(false)
  const inviteVisible = useRef(false)
  useEffect(
    () => () => {
      inviteVisible.current = false
    },
    [],
  )
  const [emails, setEmails] = useState('')
  const invitation = useDirectoryCall('collab.invite')
  const removal = useDirectoryCall('collab.remove')
  const inviting = invitation.busy
  const [removing, setRemoving] = useState<
    (typeof collaborators)[number] | null
  >(null)
  const [inviteError, setInviteError] = useState<unknown>(null)
  function changeInviteOpen(open: boolean) {
    inviteVisible.current = open
    setInviteOpen(open)
    setInviteError(null)
  }
  const repo_id = { id: BigInt(repoId) }

  async function invite() {
    if (invitation.busy) return
    setInviteError(null)
    try {
      const recipients = parseCollaboratorEmails(emails)
      for (const email of recipients) {
        if (
          collaborators.some((person) => person.email.toLowerCase() === email)
        )
          throw new Error(`${email} is already a collaborator`)
      }
      settled(
        await invitation.run({
          repo_id,
          emails: recipients.map((lower) => ({ lower })),
        }),
      )
      setAdded((rows) => [...rows, ...recipients])
      toast.success(
        recipients.length === 1
          ? 'Invitation sent'
          : `${recipients.length} invitations sent`,
      )
      setEmails('')
      changeInviteOpen(false)
    } catch (cause) {
      if (inviteVisible.current && collaboratorInviteFieldError(cause))
        setInviteError(cause)
      else
        notifyError(cause, _t({ message: 'Could not invite collaborators.' }))
    }
  }

  async function remove() {
    if (!removing || removal.busy) return
    const collaborator = removing
    try {
      settled(
        await removal.run({
          repo_id,
          email: { lower: collaborator.email.toLowerCase() },
        }),
      )
      setRemoved((rows) => [...rows, collaborator.email])
      toast.success(_t({ message: 'Collaborator removed' }))
      setRemoving(null)
    } catch (cause) {
      notifyError(cause, _t({ message: 'Could not remove collaborator.' }))
    }
  }

  if (view.status === 'pending') return <CollaboratorsSkeleton />

  const searchControl = (
    <SearchInput
      aria-label={_t({ message: 'Search collaborators' })}
      placeholder={_t({ message: 'Search collaborators…' })}
      value={search}
      onChange={(event) => setSearch(event.target.value)}
    />
  )

  return (
    <RepositoryAdminPage
      title={_t({ message: 'Collaborators' })}
      toolbar={searchControl}
      actions={
        <Button
          aria-label={_t({ message: 'Invite collaborator' })}
          className="max-md:size-8 max-md:p-0 max-md:has-data-[icon=inline-start]:pl-0 max-md:has-data-[icon=inline-end]:pr-0"
          onClick={() => {
            changeInviteOpen(true)
          }}
        >
          <HugeiconsIcon
            aria-hidden="true"
            icon={UserPlus}
            data-icon="inline-start"
          />
          <span className="hidden md:inline">
            <UiTrans>Invite collaborator</UiTrans>
          </span>
        </Button>
      }
    >
      <div className="-mt-4 md:hidden">{searchControl}</div>
      <Table
        aria-label={_t({ message: 'Repository collaborators' })}
        containerClassName="rounded-xl border bg-card"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>
              <UiTrans>Collaborator</UiTrans>
            </TableHead>
            <TableHead>
              <UiTrans>Status</UiTrans>
            </TableHead>
            <TableHead className="w-px" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleCollaborators.length ? (
            visibleCollaborators.map((collaborator) => (
              <TableRow key={collaborator.email}>
                <TableCell>
                  <CollaboratorIdentity {...collaborator} />
                </TableCell>
                <TableCell>
                  <CollaboratorStatus
                    state={collaborator.state}
                    role={collaborator.role}
                  />
                </TableCell>
                <TableCell className="py-0 text-right">
                  <Button
                    aria-label={_t({ message: `Remove ${collaborator.email}` })}
                    size="icon-sm"
                    variant="destructive"
                    disabled={removal.busy}
                    onClick={() => setRemoving(collaborator)}
                  >
                    <HugeiconsIcon aria-hidden="true" icon={Trash2} />
                  </Button>
                </TableCell>
              </TableRow>
            ))
          ) : !readError ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                className="text-center text-muted-foreground"
                colSpan={3}
              >
                {query
                  ? _t({ message: 'No matching collaborators.' })
                  : _t({ message: 'No collaborators yet.' })}
              </TableCell>
            </TableRow>
          ) : null}
          {readError ? (
            <TableErrorRow
              colSpan={3}
              message={_t({
                message:
                  'Could not refresh collaborators. The displayed results may be out of date.',
              })}
              onRetry={() => window.location.reload()}
              retrying={false}
            />
          ) : null}
        </TableBody>
      </Table>

      <Dialog open={inviteOpen} onOpenChange={changeInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              <UiTrans>Invite collaborators</UiTrans>
            </DialogTitle>
            <DialogDescription>
              <UiTrans>
                Invite one or more people to edit this repository.
              </UiTrans>
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              void invite()
            }}
          >
            <CollaboratorInviteInput
              value={emails}
              onChange={(value) => {
                setEmails(value)
                setInviteError(null)
              }}
              disabled={inviting}
              error={collaboratorInviteFieldError(inviteError)}
            />
            <DialogFooter>
              <Button
                aria-busy={inviting}
                disabled={inviting || !emails.trim()}
                type="submit"
              >
                <UiTrans>Send invitations</UiTrans>
                {inviting ? (
                  <Spinner aria-hidden="true" data-icon="inline-end" />
                ) : null}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <UiTrans>Remove collaborator?</UiTrans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.email}{' '}
              <UiTrans>will lose access to this repository.</UiTrans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <UiTrans>Cancel</UiTrans>
            </AlertDialogCancel>
            <AlertDialogAction
              aria-busy={removal.busy}
              variant="destructive"
              disabled={removal.busy}
              onClick={(event) => {
                event.preventDefault()
                void remove()
              }}
            >
              <UiTrans>Remove</UiTrans>
              {removal.busy ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </RepositoryAdminPage>
  )
}
