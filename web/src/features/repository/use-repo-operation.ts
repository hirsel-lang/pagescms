// A Repo call as a page runs it (docs/DESIGN.md §5.3): `useRepoCall` with its optimistic
// projection, the refusal sentence shown once as a toast, and the reply or a thrown
// `RefusalError` for the caller. There is no cache to invalidate: a read-set hit re-runs the
// views the call changed, and the Place's reply reconciles the projection.
import { useMemo } from 'react'
import { notifyError, toast } from '#/lib/notifications'
import {
  refusalMessage,
  useRepoCall,
  type Frozen,
  type Projection,
  type Refusal,
  type RepoCalls,
} from '#/place'

export class RefusalError extends Error {
  constructor(readonly refusal: Frozen<Refusal>) {
    super(refusalMessage(refusal))
    this.name = 'RefusalError'
  }
}

export interface RepoOperationOptions<R> {
  optimistic?: (projection: Projection) => void
  failureMessage: string
  successMessage?: string | ((reply: R) => string)
  /** The caller shows this error itself (e.g. a conflict dialog). */
  handled?: (error: unknown) => boolean
}

export function useRepoOperation<N extends keyof RepoCalls & string>(name: N) {
  const call = useRepoCall(name)
  return useMemo(
    () => ({
      busy: call.busy,
      async run(
        args: RepoCalls[N]['args'],
        options: RepoOperationOptions<RepoCalls[N]['reply']>,
      ): Promise<RepoCalls[N]['reply']> {
        let settled
        try {
          settled = await call.run(args, { optimistic: options.optimistic })
        } catch (error) {
          notifyError(error, options.failureMessage)
          throw error
        }
        if (settled.ok) {
          const reply = settled.value as RepoCalls[N]['reply']
          if (options.successMessage)
            toast.success(
              typeof options.successMessage === 'function'
                ? options.successMessage(reply)
                : options.successMessage,
            )
          return reply
        }
        const error = settled.refusal
          ? new RefusalError(settled.refusal)
          : new Error(settled.failure)
        if (!options.handled?.(error))
          notifyError(error, options.failureMessage)
        throw error
      },
    }),
    [call],
  )
}
