import { notifyError } from '#/lib/notifications'
import { useEffect, useRef, useState } from 'react'
import { useLingui as useUiMessages } from '@lingui/react/macro'
import { LanguageField } from './language-field'
import { activateLocale } from '#/i18n/catalogs'
import { isLocale, localeCookie } from '#/i18n/locale'
import { useDirectoryCall } from '#/place'
import { settled } from './directory-session'

/**
 * The language menu. Signed in, the choice is saved with `account.language` (the `me` view
 * then carries it to the user's other tabs); on the sign-in pages (`anonymous`) only the
 * cookie keeps it.
 */
export function LanguagePreference({
  anonymous = false,
}: {
  anonymous?: boolean
}) {
  return anonymous ? <LanguageChooser /> : <AccountLanguage />
}

function AccountLanguage() {
  const language = useDirectoryCall('account.language')
  return (
    <LanguageChooser
      save={async (value) => {
        settled(await language.run({ language: value }))
      }}
    />
  )
}

function LanguageChooser({
  save,
}: {
  save?: (language: string) => Promise<void>
}) {
  const { i18n, t } = useUiMessages()
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const pending = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    setReady(true)
    return () => {
      mounted.current = false
    }
  }, [])
  async function change(value: string) {
    if (!isLocale(value) || pending.current) return
    pending.current = true
    setBusy(true)
    try {
      // Load the catalog before saving so a failed chunk download leaves the old preference intact.
      const { setupI18n } = await import('@lingui/core')
      const next = setupI18n()
      await activateLocale(next, value)
      await save?.(value)
      // A saved account language applies even if the user left the page meanwhile.
      if (!save && !mounted.current) return
      document.cookie = `${localeCookie}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
      i18n.loadAndActivate({ locale: value, messages: next.messages })
    } catch (error) {
      if (save || mounted.current)
        notifyError(error, t`Could not change language. Try again.`)
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }
  return (
    <LanguageField
      anonymous={save === undefined}
      disabled={!ready || busy}
      busy={busy}
      onChange={(value) => void change(value)}
    />
  )
}
