import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { Spinner } from '#/components/ui/spinner'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '#/components/ui/dialog'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { useDirectoryCall } from '#/place'
import { notifyError, toast } from '#/lib/notifications'
import { settled } from '#/features/account/directory-session'
import { useRepository } from '#/features/repository/repository-context'
import { canCreateBranch } from './branch-picker'

export function CreateBranchDialog({
  open,
  onOpenChange,
  owner,
  repo,
  branch,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owner: string
  repo: string
  branch: string
}) {
  const { t: _t } = useUiMessages()

  const [name, setName] = useState('')
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const openRef = useRef(open)
  openRef.current = open
  // The shell view's branches, live: the new branch appears there once GitHub has it.
  const { repoId, branches } = useRepository()
  const call = useDirectoryCall('repos.branch_create')
  const creating = call.busy
  const router = useRouter()
  const valid = !creating && canCreateBranch(name, branches)
  function changeOpen(next: boolean) {
    onOpenChange(next)
    if (!next) {
      setName('')
    }
  }
  async function create() {
    if (!valid) return
    const origin = router.state.location.href
    const created = name.trim()
    try {
      settled(
        await call.run({
          repo: { id: BigInt(repoId) },
          name: created,
          from: branch,
        }),
      )
    } catch (cause) {
      notifyError(cause, _t({ message: 'Could not create the branch.' }))
      return
    }
    toast.success(`Branch “${created}” created`)
    if (
      !mounted.current ||
      !openRef.current ||
      router.state.location.href !== origin
    )
      return
    onOpenChange(false)
    setName('')
    await router.navigate({
      to: '/github/$owner/$repo/$branch',
      params: { owner, repo, branch: created },
    })
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <UiTrans>Create branch</UiTrans>
          </DialogTitle>
          <DialogDescription>
            <UiTrans>Create a branch from “{branch}”.</UiTrans>
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void create()
          }}
        >
          <Field>
            <FieldLabel htmlFor="new-branch-name">
              <UiTrans>Branch name</UiTrans>
            </FieldLabel>
            <Input
              id="new-branch-name"
              autoFocus
              value={name}
              disabled={creating}
              onChange={(event) => setName(event.target.value)}
              placeholder={_t({ message: 'feature/new-branch' })}
            />
          </Field>
          <DialogFooter>
            <Button
              variant="outline"
              type="button"
              onClick={() => changeOpen(false)}
            >
              <UiTrans>Cancel</UiTrans>
            </Button>
            <Button aria-busy={creating} type="submit" disabled={!valid}>
              <UiTrans>Create branch</UiTrans>
              {creating ? (
                <Spinner aria-hidden="true" data-icon="inline-end" />
              ) : null}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
