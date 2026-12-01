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
import {
  isRepositoryUnavailable,
  RepositoryUnavailableError,
} from '#/features/repository/repository-unavailable-error'
import { useEditedEntry } from '#/features/content/use-edited-entry'
import { RepoOpenError, refusalMessage, type Refusal } from '#/place'

import { ContentEntryEditor } from '#/components/content-entry-editor'
import { ContentEntrySkeleton } from '#/components/content-entry-skeleton'

export const Route = createFileRoute('/github/$owner/$repo/$branch/file/$name')(
  {
    validateSearch: (search: Record<string, unknown>): { locale?: string } => ({
      locale: typeof search.locale === 'string' ? search.locale : undefined,
    }),
    pendingMs: 100,
    pendingComponent: ContentEntrySkeleton,
    pendingMinMs: 0,
    notFoundComponent: RepositoryNotFound,
    errorComponent: RepositoryError,
    component: FixedFileEditor,
    head: ({ params, matches, match }) =>
      match.status === 'notFound' || match._notFound
        ? pageTitle(
            translateMessage(
              matches[0].context.i18n,
              msg({ message: 'Page not found' }),
            ),
            params,
          )
        : pageTitle(params.name, params),
  },
)

function FixedFileEditor() {
  const params = useRepositoryCoordinates(Route.useParams())
  const search = Route.useSearch()
  useRepositoryResource(params.name, 'file')
  const edited = useEditedEntry(params.name, undefined, search.locale)
  if (!edited.schema) throw notFound()
  if (edited.view.status === 'refused' || edited.view.status === 'ended') {
    const error = new RepoOpenError(
      (edited.view.status === 'refused' ? edited.view.refusal : undefined) as
        Refusal | undefined,
      edited.view.status === 'refused'
        ? refusalMessage(edited.view.refusal)
        : 'The repository closed',
    )
    // A file that is absent and may not be created is this page's error, as upstream showed it.
    return isRepositoryUnavailable(error) ? (
      <RepositoryUnavailableError error={error} reset={() => {}} />
    ) : (
      <RepositoryError error={error} reset={() => {}} />
    )
  }
  if (!edited.entry) return <ContentEntrySkeleton />
  const store = {
    schema: edited.schema,
    entryId: edited.entryId,
    draft: edited.draft,
    pending: edited.pending,
  }
  return (
    <ContentEntryEditor
      afterDeleteHref={`/github/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/${encodeURIComponent(params.branch)}`}
      coordinates={{ ...params, path: edited.entry.path }}
      initial={edited.entry}
      store={store}
      locale={search.locale}
    />
  )
}
