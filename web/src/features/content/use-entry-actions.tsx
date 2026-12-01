import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { useState, useRef, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '#/components/ui/dialog'
import { Button } from '#/components/ui/button'
import { useRouter } from '@tanstack/react-router'
import { useRepoOperation } from '#/features/repository/use-repo-operation'
import type { Projection } from '#/place'
import type { DraftSession } from '#/features/drafts/draft-session'

// Delete, rename and move of one entry as Repo calls (docs/DESIGN.md §2.5). The Repo moves or
// drops the caller's drafts with the files, so the page only stores what was typed first.

export interface FileCoordinates {
  branch: string
  /** The collection. */
  name: string
  path: string
}
type Draft = Pick<DraftSession<unknown>, 'flush'>
type Optimistic = (projection: Projection) => void

export function useEntryActions() {
  const { t: _t } = useUiMessages()

  type Move = { path: string; newPath: string }
  const [plan, setPlan] = useState<Move[] | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const resolver = useRef<((accept: boolean) => void) | undefined>(undefined)
  useEffect(
    () => () => {
      resolver.current?.(false)
    },
    [],
  )
  function finish(accept: boolean) {
    setPlanOpen(false)
    resolver.current?.(accept)
    resolver.current = undefined
  }
  const renamePlan = useRepoOperation('entry.rename_plan')
  async function confirmRename(coordinates: FileCoordinates, newPath: string) {
    const reply = await renamePlan.run(
      {
        key: {
          branch: coordinates.branch,
          entry_id: {
            tag: 'Entry',
            values: [coordinates.name, coordinates.path],
          },
        },
        new_path: newPath,
      },
      { failureMessage: _t({ message: 'Could not prepare the rename.' }) },
    )
    const moves = reply.map((move) => ({
      path: move.path,
      newPath: move.new_path,
    }))
    if (moves.length > 1) {
      setPlan(moves)
      setPlanOpen(true)
      if (
        !(await new Promise<boolean>((resolve) => {
          resolver.current?.(false)
          resolver.current = resolve
        }))
      )
        return null
    }
    return moves
  }
  const confirmationDialog = (
    <Dialog
      open={planOpen}
      onOpenChange={(open) => {
        if (!open) finish(false)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <UiTrans>Rename translations</UiTrans>
          </DialogTitle>
          <DialogDescription>
            <UiTrans>
              These files will be renamed together in one commit.
            </UiTrans>
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-64 space-y-2 overflow-auto text-sm">
          {plan?.map((move) => (
            <li key={move.path}>
              <div className="break-all text-muted-foreground">{move.path}</div>
              <div className="break-all">→ {move.newPath}</div>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => finish(false)}>
            <UiTrans>Cancel</UiTrans>
          </Button>
          <Button onClick={() => finish(true)}>
            <UiTrans>Rename translations</UiTrans>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
  const router = useRouter()
  const removal = useRepoOperation('entry.delete')
  const rename = useRepoOperation('entry.rename')
  const move = useRepoOperation('entry.move')
  async function remove(
    coordinates: FileCoordinates,
    sha: string,
    href?: string,
    draft?: Draft,
    optimistic?: Optimistic,
  ) {
    const origin = router.state.location.href
    await draft?.flush()
    await removal.run(
      {
        branch: coordinates.branch,
        collection: coordinates.name,
        file: { path: coordinates.path, sha: { hex: sha } },
      },
      {
        optimistic,
        failureMessage: _t({
          message: 'Could not complete the file operation.',
        }),
        successMessage: _t({ message: 'File deleted' }),
      },
    )
    if (href && router.state.location.href === origin)
      await router.navigate({ href })
  }
  async function changePath(
    coordinates: FileCoordinates,
    sha: string,
    request: { filename?: string; newPath?: string },
    hrefBase?: string,
    draft?: Draft,
    optimistic?: (destination: string) => Optimistic,
  ) {
    const directory = coordinates.path.split('/').slice(0, -1).join('/')
    const requested =
      request.newPath ??
      [directory, request.filename!.trim()].filter(Boolean).join('/')
    const moves = await confirmRename(coordinates, requested)
    if (!moves) return null
    const origin = router.state.location.href
    const destination =
      moves.find((entry) => entry.path === coordinates.path)?.newPath ??
      requested
    await draft?.flush()
    const args = {
      branch: coordinates.branch,
      collection: coordinates.name,
      file: { path: coordinates.path, sha: { hex: sha } },
      new_path: destination,
    }
    const options = {
      optimistic: optimistic?.(destination),
      failureMessage: _t({
        message: 'Could not complete the file operation.',
      }),
      successMessage: _t({ message: 'File renamed' }),
    }
    const op = request.newPath
      ? await move.run(args, options)
      : await rename.run({ ...args, rewrite_references: false }, options)
    if (hrefBase && router.state.location.href === origin) {
      const locale = new URLSearchParams(router.state.location.searchStr).get(
        'locale',
      )
      await router.navigate({
        href: `${hrefBase}/${destination.split('/').map(encodeURIComponent).join('/')}${locale ? '?locale=' + encodeURIComponent(locale) : ''}`,
      })
    }
    return op
  }
  const changeName = (
    coordinates: FileCoordinates,
    sha: string,
    filename: string,
    hrefBase?: string,
    draft?: Draft,
    optimistic?: (destination: string) => Optimistic,
  ) => changePath(coordinates, sha, { filename }, hrefBase, draft, optimistic)
  return {
    remove,
    changeName,
    changePath,
    confirmationDialog,
    busy: removal.busy || rename.busy || move.busy,
  }
}
