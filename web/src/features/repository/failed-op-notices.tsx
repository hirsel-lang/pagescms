// Upstream reported a write that failed after its page was left with a toast wherever its author
// was by then. Here a commit ends in the Repo's outbox, so the branch layout watches the
// caller's failed commits (`failed_ops`) and announces each one that fails while it is open.
import { useEffect, useRef } from 'react'
import { useLingui as useUiMessages } from '@lingui/react/macro'
import { toast } from '#/lib/notifications'
import { useRepoView, type FailedOp, type Frozen } from '#/place'

export function FailedOpNotices({ branch }: { branch: string }) {
  const { t: _t } = useUiMessages()
  const view = useRepoView('failed_ops', { branch })
  // The failures already there when the branch opened were announced before, or never could be.
  const seen = useRef<Set<bigint>>(undefined)
  const value = view.status === 'ready' ? view.value : undefined
  useEffect(() => {
    if (!value) return
    if (!seen.current) {
      seen.current = new Set(value.map((failed) => failed.op.n))
      return
    }
    for (const failed of value) {
      if (seen.current.has(failed.op.n)) continue
      seen.current.add(failed.op.n)
      toast.error(message(failed))
    }
  }, [value])
  useEffect(() => {
    seen.current = undefined
  }, [branch])
  function message(failed: Frozen<FailedOp>) {
    switch (failed.kind.tag) {
      case 'ConfigSave':
        return _t({
          message:
            'Could not update configuration. Your local draft is retained.',
        })
      case 'MediaFolder':
      case 'MediaRename':
      case 'MediaMove':
      case 'MediaDelete':
        return _t({ message: 'Could not complete the media operation.' })
      default:
        return _t({
          message:
            'Could not complete the file operation. Your local draft is retained.',
        })
    }
  }
  return null
}
