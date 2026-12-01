import { msg } from '@lingui/core/macro'
import { LocalizedRouteHead } from '#/i18n/localized-route-head'
import { useLingui } from '@lingui/react'

import type { I18n } from '@lingui/core'
import { activateLocale } from '#/i18n/catalogs'
import { Suspense } from 'react'
import { deferredComponent } from '#/lib/deferred-component'
import {
  HeadContent,
  Link,
  Outlet,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import { DirectoryProvider, type PagesPlace } from '#/place'
import { AccountProviders } from '#/features/account/account-providers'
import type { AuthenticationState } from '#/lib/authentication'
import { Button } from '#/components/ui/button'
import { StartupError } from '#/components/startup-error'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'

import '../styles.css'

export interface MyRouterContext {
  i18n: I18n
  /** `GET /api/session`, read once per tab (`refreshSession` re-reads it). */
  session: () => Promise<AuthenticationState>
  /** The tab's Directory; only opened for a signed-in session. */
  directory: () => Promise<PagesPlace>
}

const Toaster = deferredComponent(async () => {
  const module = await import('#/components/ui/sonner')
  return { default: module.Toaster }
})

const descriptionMessage = msg({
  message: 'The open-source CMS for GitHub repositories.',
})
const socialImageAlt = msg({ message: 'Pages CMS social card' })
const LocalAccountData = deferredComponent(async () => {
  const module = await import('#/features/account/local-account-data')
  return { default: module.LocalAccountData }
})
const ComponentPreloading = deferredComponent(() =>
  import('#/components/component-preloading').catch(() => ({
    default: () => null,
  })),
)

export const Route = createRootRouteWithContext<MyRouterContext>()({
  staleTime: Infinity,
  preloadStaleTime: Infinity,
  loader: async ({ context }) => {
    const session = await context.session()
    const locale = session.locale ?? 'en'
    document.documentElement.lang = locale
    const [directory] = await Promise.all([
      session.user ? context.directory() : undefined,
      activateLocale(context.i18n, locale),
    ])
    return { directory }
  },
  head: () => ({ meta: [{ title: 'Pages CMS' }] }),
  errorComponent: StartupError,
  notFoundComponent: NotFound,
  shellComponent: RootDocument,
  component: RootComponent,
})

/** Signed in, the app sits under the Directory; signed out, there is none to provide. */
function RootComponent() {
  const { directory } = Route.useLoaderData()
  return directory ? (
    <DirectoryProvider place={directory}>
      <AccountProviders>
        <Outlet />
      </AccountProviders>
    </DirectoryProvider>
  ) : (
    <Outlet />
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const { i18n } = useLingui()
  return (
    <>
      <HeadContent />
      <LocalizedRouteHead
        description={i18n._(descriptionMessage)}
        imageAlt={i18n._(socialImageAlt)}
      />
      {children}
      <Suspense fallback={null}>
        <Toaster position="bottom-right" />
        <LocalAccountData />
      </Suspense>
      <Suspense fallback={null}>
        <ComponentPreloading />
      </Suspense>
      {import.meta.env.DEV &&
      import.meta.env.VITE_DISABLE_TANSTACK_DEVTOOLS !== 'true' ? (
        <TanStackRouterDevtools position="bottom-right" />
      ) : null}
    </>
  )
}

function NotFound() {
  const { i18n: fallbackI18n } = useLingui()
  return (
    <main className="flex min-h-screen items-center justify-center p-4 md:p-6">
      <Empty className="max-w-xs p-0">
        <EmptyHeader>
          <EmptyTitle>
            {fallbackI18n._(
              /* i18n */ {
                id: 'core.fallback.bc3023b360',
                message: 'Page not found',
              },
            )}
          </EmptyTitle>
          <EmptyDescription>
            {fallbackI18n._(
              /* i18n */ {
                id: 'core.fallback.78fbb3370a',
                message:
                  'The page you requested does not exist or may have moved.',
              },
            )}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild size="sm">
            <Link to="/">
              {fallbackI18n._(
                /* i18n */ {
                  id: 'core.fallback.a3d070bc45',
                  message: 'Return home',
                },
              )}
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}
