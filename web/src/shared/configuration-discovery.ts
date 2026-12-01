import { isRecord } from '#/shared/json'

function configuredActionNames(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((candidate) => {
    if (!isRecord(candidate)) return []
    if (candidate.type === 'group')
      return configuredActionNames(candidate.items)
    return Array.isArray(candidate.actions)
      ? candidate.actions.flatMap((action) =>
          isRecord(action) && typeof action.name === 'string'
            ? [action.name]
            : [],
        )
      : []
  })
}

export function getConfigurationActionNames(
  configuration: Record<string, unknown>,
) {
  return [
    ...new Set([
      ...(Array.isArray(configuration.actions)
        ? configuration.actions.flatMap((action) =>
            isRecord(action) && typeof action.name === 'string'
              ? [action.name]
              : [],
          )
        : []),
      ...configuredActionNames(configuration.content),
      ...configuredActionNames(configuration.media),
    ]),
  ]
}
