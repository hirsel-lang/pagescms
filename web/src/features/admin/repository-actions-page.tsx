import { useLingui as useUiMessages } from '@lingui/react/macro'
import { getRouteApi } from '@tanstack/react-router'
import { ActionsPage } from './actions-page'
import { ConfigurationRequired } from '#/features/repository/configuration-required'
import { useRepository } from '#/features/repository/repository-context'

const route = getRouteApi('/github/$owner/$repo/$branch/actions')
export function RepositoryActionsPage() {
  const { t: _t } = useUiMessages()

  const repository = useRepository()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  return repository.configuration ? (
    <ActionsPage
      actionName={search.action}
      onActionFilter={(action) => void navigate({ search: { action } })}
    />
  ) : (
    <ConfigurationRequired
      invalid={repository.configurationInvalid}
      title={_t({ message: 'Actions' })}
      coordinates={repository}
      canConfigure={repository.canViewGitHub && repository.canPush}
    />
  )
}
