import { registerErrorTranslations } from './errors'
import type { I18n } from '@lingui/core'
import type { Locale } from './locale'

export async function activateLocale(i18n: I18n, locale: Locale) {
  const loaders = {
    en: () => import('../locales/en/messages.po'),
    de: () => import('../locales/de/messages.po'),
    ja: () => import('../locales/ja/messages.po'),
    fr: () => import('../locales/fr/messages.po'),
    es: () => import('../locales/es/messages.po'),
    'pt-BR': () => import('../locales/pt-BR/messages.po'),
    'zh-CN': () => import('../locales/zh-CN/messages.po'),
  }
  const [messages, errors] = await Promise.all([
    loaders[locale]().then((module) => module.messages),
    import('./known-errors')
      .then((module) => module.errors)
      .catch((error) => {
        console.warn('Error translations unavailable', error)
        return []
      }),
  ])
  registerErrorTranslations(i18n, errors)
  i18n.loadAndActivate({ locale, messages })
}
