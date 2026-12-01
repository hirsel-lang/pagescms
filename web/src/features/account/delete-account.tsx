import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { deleteAccountDescription } from './account-copy'
import { notifyError } from '#/lib/notifications'
import { Spinner } from '#/components/ui/spinner'
import { useEffect, useState } from 'react'
import { OperationError } from '#/components/operation-error'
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
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  closeDirectory,
  signOut as endSession,
  useDirectoryCall,
} from '#/place'
import { DirectoryCallError, settled } from './directory-session'
import { cn } from 'cn'
import { settingsRowClassName } from '#/components/settings-row'

export function DeleteAccount({
  user,
}: {
  user: { id: string; email: string }
}) {
  const { t: _t, i18n: _i18n } = useUiMessages()

  const deletion = useDirectoryCall('account.delete')
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [reauthenticate, setReauthenticate] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])

  async function signOut(destination: string) {
    const result = await endSession()
    if (result.error) throw new Error('Could not sign out. Try again.')
    await closeDirectory()
    window.location.assign(destination)
  }

  async function remove() {
    if (busy || email.trim().toLowerCase() !== user.email.toLowerCase()) return
    setBusy(true)
    setError(null)
    try {
      // Step 1 of the `DeleteAccount` op revokes every session, this tab's too; the Directory
      // finishes the op without the tab (docs/DESIGN.md §3.6).
      settled(await deletion.run({ email_confirmation: email.trim() }))
      const { clearDeletedAccountData } =
        await import('./local-account-storage')
      await clearDeletedAccountData(user.id).catch(() => undefined)
      await closeDirectory()
      window.location.assign('/sign-in?deleted=true')
    } catch (cause) {
      if (isReauthentication(cause)) {
        setReauthenticate(true)
        setError(new Error('Sign in again before deleting your account.'))
        return
      }
      notifyError(
        cause,
        _t({ message: 'Could not delete your account. Try again.' }),
        {
          account: user.id,
        },
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="danger-zone-title">
      <h2 id="danger-zone-title" className="text-base font-medium">
        <UiTrans>Danger zone</UiTrans>
      </h2>
      <div className="rounded-xl border bg-card px-4">
        <div className={cn(settingsRowClassName, 'py-4')}>
          <div className="min-w-0 text-sm">
            <p className="font-medium">
              <UiTrans>Delete account</UiTrans>
            </p>
            <p className="mt-0.5 text-muted-foreground">
              {_i18n._(deleteAccountDescription)}
            </p>
          </div>
          <AlertDialog
            open={open}
            onOpenChange={(value) => {
              if (busy) return
              setOpen(value)
              if (!value) {
                setEmail('')
                setError(null)
                setReauthenticate(false)
              }
            }}
          >
            <AlertDialogTrigger asChild>
              <Button
                className="justify-self-end"
                disabled={!ready}
                variant="destructive"
              >
                <UiTrans>Delete account</UiTrans>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  <UiTrans>Delete your account?</UiTrans>
                </AlertDialogTitle>
                <AlertDialogDescription>
                  <UiTrans>
                    Your profile, sign-in methods and collaborator access will
                    be permanently deleted. GitHub repositories and their
                    content will be kept. This cannot be undone.
                  </UiTrans>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <form
                id="delete-account-form"
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void remove()
                }}
              >
                <Field>
                  <FieldLabel htmlFor="delete-account-email">
                    <UiTrans>Enter {user.email} to confirm</UiTrans>
                  </FieldLabel>
                  <Input
                    id="delete-account-email"
                    type="email"
                    autoComplete="off"
                    value={email}
                    disabled={busy}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </Field>
                <OperationError
                  error={error}
                  title={_t({ message: 'Sign in again' })}
                  fallback={_t({
                    message: 'Could not delete your account. Try again.',
                  })}
                />
              </form>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>
                  <UiTrans>Cancel</UiTrans>
                </AlertDialogCancel>
                {reauthenticate ? (
                  <Button
                    aria-busy={busy}
                    disabled={busy}
                    onClick={() => {
                      setBusy(true)
                      void signOut('/sign-in?redirect=%2Fsettings').catch(
                        (cause) => {
                          notifyError(
                            cause,
                            _t({ message: 'Could not sign out. Try again.' }),
                            {
                              account: user.id,
                            },
                          )
                          setBusy(false)
                        },
                      )
                    }}
                  >
                    <UiTrans>Sign in again</UiTrans>
                    {busy ? (
                      <Spinner aria-hidden="true" data-icon="inline-end" />
                    ) : null}
                  </Button>
                ) : (
                  <Button
                    aria-busy={busy}
                    form="delete-account-form"
                    type="submit"
                    variant="destructive"
                    disabled={
                      busy ||
                      email.trim().toLowerCase() !== user.email.toLowerCase()
                    }
                  >
                    <UiTrans>Delete account</UiTrans>
                    {busy ? (
                      <Spinner aria-hidden="true" data-icon="inline-end" />
                    ) : null}
                  </Button>
                )}
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </section>
  )
}

/** §3.6: a session older than 24 h must sign in again before the account can be deleted. */
function isReauthentication(error: unknown) {
  const refusal =
    error instanceof DirectoryCallError ? error.refusal : undefined
  return (
    refusal?.tag === 'PermissionDenied' &&
    refusal.value === 'reauthentication-required'
  )
}
