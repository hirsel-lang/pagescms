import { bindBrowserI18n } from './i18n/errors'
import { setupI18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { createRouter as createTanStackRouter } from '@tanstack/react-router'

import { RootError } from './components/root-error'
import { readSession, sharedDirectory } from './place'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const context = {
    i18n: setupI18n({ locale: 'en', messages: { en: {} } }),
    session: readSession,
    directory: sharedDirectory,
  }

  bindBrowserI18n(context.i18n)

  const router = createTanStackRouter({
    routeTree,
    context,
    Wrap: ({ children }) => (
      <I18nProvider i18n={context.i18n}>{children}</I18nProvider>
    ),
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: RootError,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
