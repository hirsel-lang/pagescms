import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'

import { RepoOpenError, signOut } from '#/place'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { RootError } from '#/components/root-error'
import { getSignInUrl } from '#/lib/auth-redirect'
import { notifyError } from '#/lib/notifications'

/** The Directory refused to open the repository: it does not exist or the caller has no access. */
export function isRepositoryUnavailable(error: unknown) {
  const tag = error instanceof RepoOpenError ? error.refusal?.tag : undefined
  return tag === 'NotFound' || tag === 'PermissionDenied'
}

export function RepositoryUnavailableError(props: ErrorComponentProps) {
  const { t } = useUiMessages()
  const [pending, setPending] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  if (!isRepositoryUnavailable(props.error)) return <RootError {...props} />

  async function switchAccount() {
    setPending(true)
    try {
      const result = await signOut()
      if (result.error) throw new Error(result.error.message)
      window.location.assign(
        getSignInUrl(window.location.pathname + window.location.search),
      )
    } catch (error) {
      notifyError(error, t({ message: 'Could not sign out.' }))
      setPending(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4 md:p-6">
      <Empty className="max-w-sm">
        <EmptyHeader>
          <EmptyTitle>
            <UiTrans>Repository not found</UiTrans>
          </EmptyTitle>
          <EmptyDescription>
            <UiTrans>
              This repository may not exist, or you may not have access to it.
              If you were invited, sign in with the account that received the
              invitation.
            </UiTrans>
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline">
            <Link to="/">
              <UiTrans>Back to projects</UiTrans>
            </Link>
          </Button>
          <Button
            disabled={!ready || pending}
            aria-busy={pending}
            onClick={() => void switchAccount()}
          >
            <UiTrans>Switch account</UiTrans>
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}
