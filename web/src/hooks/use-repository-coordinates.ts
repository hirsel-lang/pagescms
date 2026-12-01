import { useMemo } from 'react'
import { useRepository } from '#/features/repository/repository-context'

/** Route coordinates with the identity of the repository the layout opened. */
export function useRepositoryCoordinates<
  T extends { owner: string; repo: string },
>(coordinates: T) {
  const { repoId, source } = useRepository()
  return useMemo(
    () => ({ ...coordinates, repoId, source }),
    [coordinates, repoId, source],
  )
}
