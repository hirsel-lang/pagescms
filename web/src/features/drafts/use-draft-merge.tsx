import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { CatchBoundary } from '@tanstack/react-router'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '#/components/ui/dialog'
import { EditorSkeleton } from '#/components/editor-skeleton'
import { OperationError } from '#/components/operation-error'
import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import { withErrorNotification } from '#/lib/notifications'
import { mergeField } from './draft-merge-fields'
import { mergeDraft } from './merge-draft'
import type { DraftSession, DraftState } from './draft-session'
import type { ReferenceContext } from '#/features/editor/fields/field-types'
import type { DraftMergeDialog as DraftMergeDialogComponent } from './draft-merge-dialog'

// React.lazy erases generic props; the loaded component keeps the same contract.
const DraftMergeDialog = lazy(() =>
  import('./draft-merge-dialog').then((module) => ({
    default: module.DraftMergeDialog,
  })),
) as typeof DraftMergeDialogComponent

const noopSubscribe = () => () => {}
const none = () => undefined

/**
 * The three-way review of a draft in `Conflict` (docs/DESIGN.md §5.5): GitHub refused the save
 * because the file changed, the Repo stored GitHub's text as `Latest`, and the view says so.
 * The dialog opens by itself once per conflicting blob; `review()` reopens it. Applying calls
 * `entry.resolve` with the merged value, which saves it on the latest blob.
 */
export function useDraftMerge<T>(
  session: DraftSession<T> | undefined,
  label: string,
  fields?: unknown,
  context?: ReferenceContext,
  message?: () => string | undefined,
) {
  const { t: _t } = useUiMessages()

  const state = useSyncExternalStore<DraftState<T> | undefined>(
    session?.subscribe ?? noopSubscribe,
    session?.getSnapshot ?? none,
    none,
  )
  const [dismissed, setDismissed] = useState<string>()
  const [error, setError] = useState<unknown>(null)
  const conflict =
    state?.phase === 'conflict' && state.latest ? state.latest : undefined
  const open = Boolean(session && conflict && dismissed !== conflict.sha)
  const plan =
    open && state && conflict
      ? mergeDraft(
          state.base,
          state.value,
          conflict.value,
          (path) => mergeField(path, fields)?.type === 'block',
        )
      : undefined

  function close() {
    setError(null)
    if (conflict) setDismissed(conflict.sha)
  }

  function apply(value: T) {
    if (!session) return Promise.resolve()
    return withErrorNotification(
      async () => {
        try {
          await session.resolve(value, message?.())
          setError(null)
        } catch (cause) {
          setError(cause)
          throw cause
        }
      },
      _t({ message: 'Could not save your changes. Your draft is retained.' }),
    )
  }

  return {
    /** The draft is in conflict, whether or not the dialog is showing. */
    conflicted: Boolean(conflict),
    review: () => setDismissed(undefined),
    error: plan ? null : error,
    loading: false,
    clearError: () => setError(null),
    dialog: plan ? (
      <CatchBoundary
        getResetKey={() => conflict!.sha}
        errorComponent={({ error: failure }) => (
          <DraftReviewPending error={failure} onClose={close} />
        )}
      >
        <Suspense fallback={<DraftReviewPending onClose={close} />}>
          <DraftMergeDialog
            key={conflict!.sha}
            plan={plan}
            label={label}
            fields={fields}
            context={context}
            loadError={error}
            onClose={close}
            onApply={apply}
          />
        </Suspense>
      </CatchBoundary>
    ) : null,
  }
}

function DraftReviewPending({
  onClose,
  error,
}: {
  onClose: () => void
  error?: unknown
}) {
  const { t: _t } = useUiMessages()

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <UiTrans>Review changes</UiTrans>
          </DialogTitle>
          <DialogDescription>
            <UiTrans>Your draft is retained while the review loads.</UiTrans>
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <OperationError
            error={error}
            title={_t({ message: 'Could not load change review' })}
            onRetry={() => window.location.reload()}
            retryLabel={_t({ message: 'Reload page' })}
          />
        ) : (
          <EditorSkeleton label={_t({ message: 'Loading change review' })} />
        )}
      </DialogContent>
    </Dialog>
  )
}
