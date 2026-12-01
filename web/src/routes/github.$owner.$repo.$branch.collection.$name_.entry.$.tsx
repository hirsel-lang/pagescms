import { msg } from '@lingui/core/macro'
import { translateMessage } from '#/i18n/message'

import {
  RepositoryNotFound,
  RepositoryError,
} from '#/features/repository/repository-route-state'
import { useRepositoryCoordinates } from '#/hooks/use-repository-coordinates'
import { pageTitle } from '#/lib/page-title'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { useRepositoryResource } from '#/features/repository/repository-route-resource'
import { RepositoryUnavailableError } from '#/features/repository/repository-unavailable-error'
import { useEditedEntry } from '#/features/content/use-edited-entry'
import { RepoOpenError, refusalMessage, type Refusal } from '#/place'

import { ContentEntryEditor } from '#/components/content-entry-editor'
import { ContentEntrySkeleton } from '#/components/content-entry-skeleton'

export const Route = createFileRoute(
  '/github/$owner/$repo/$branch/collection/$name_/entry/$',
)({
  validateSearch: (search: Record<string, unknown>): { locale?: string } => ({
    locale: typeof search.locale === 'string' ? search.locale : undefined,
  }),
  pendingMs: 100,
  pendingMinMs: 0,
  pendingComponent: ContentEntrySkeleton,
  notFoundComponent: RepositoryNotFound,
  errorComponent: RepositoryError,
  component: CollectionEntryEditor,
  head: ({ params, matches, match }) =>
    match.status === 'notFound' || match._notFound
      ? pageTitle(
          translateMessage(
            matches[0].context.i18n,
            msg({ message: 'Page not found' }),
          ),
          params,
        )
      : pageTitle(
          translateMessage(
            matches[0].context.i18n,
            msg({
              message: `Edit ${params._splat ?? 'entry'} | ${params.name}`,
            }),
          ),
          params,
        ),
})

function CollectionEntryEditor() {
  const params = useRepositoryCoordinates(Route.useParams())
  const path = params._splat!
  const search = Route.useSearch()
  useRepositoryResource(params.name, 'collection')
  const edited = useEditedEntry(params.name, path)
  if (!edited.schema) throw notFound()
  if (edited.view.status === 'refused' || edited.view.status === 'ended')
    return (
      <RepositoryUnavailableError
        error={
          new RepoOpenError(
            (edited.view.status === 'refused'
              ? edited.view.refusal
              : undefined) as Refusal | undefined,
            edited.view.status === 'refused'
              ? refusalMessage(edited.view.refusal)
              : 'The repository closed',
          )
        }
        reset={() => {}}
      />
    )
  if (!edited.entry) return <ContentEntrySkeleton />
  const store = {
    schema: edited.schema,
    entryId: edited.entryId,
    draft: edited.draft,
    pending: edited.pending,
  }
  const locale = search.locale ?? edited.entry.locale ?? undefined
  return (
    <ContentEntryEditor
      afterDeleteHref={`/github/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/${encodeURIComponent(params.branch)}/collection/${encodeURIComponent(params.name)}${locale ? '?locale=' + encodeURIComponent(locale) : ''}`}
      coordinates={{ ...params, path }}
      initial={edited.entry}
      store={store}
      locale={locale}
      renameBaseHref={`/github/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/${encodeURIComponent(params.branch)}/collection/${encodeURIComponent(params.name)}/entry`}
    />
  )
}
