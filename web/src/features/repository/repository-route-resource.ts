import { notFound } from '@tanstack/react-router'
import {
  findContentSchema,
  findMediaSchema,
} from '#/shared/configuration-content'
import { useRepository } from './repository-context'

export type RepositoryResourceType = 'collection' | 'file' | 'media'

/** Whether the visible configuration names `name` as a resource of `type`. */
export function hasRepositoryResource(
  configuration: Record<string, unknown> | null,
  name: string,
  type: RepositoryResourceType,
) {
  const schema =
    configuration &&
    (type === 'media'
      ? findMediaSchema(configuration, name)
      : findContentSchema(configuration, name))
  return Boolean(schema && (type === 'media' || schema.type === type))
}

/** A page of a resource the caller's configuration does not name is the route's 404. */
export function useRepositoryResource(
  name: string,
  type: RepositoryResourceType,
) {
  const { configuration } = useRepository()
  if (!hasRepositoryResource(configuration, name, type)) throw notFound()
}
