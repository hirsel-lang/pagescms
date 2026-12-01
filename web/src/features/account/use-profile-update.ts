import { refreshSession, useDirectoryCall } from '#/place'
import type { ProfileUpdate } from '#/lib/profile'
import { settled } from './directory-session'

/**
 * `account.update`. The `me` view carries the saved profile to every page; the reply is the
 * profile as sent. `image` left out keeps the picture, `null` removes it.
 */
export function useProfileUpdate() {
  const update = useDirectoryCall('account.update')
  return {
    isPending: update.busy,
    async mutateAsync(data: ProfileUpdate & { image?: string | null }) {
      const name = data.name.trim()
      settled(
        await update.run({
          name,
          image:
            data.image === undefined
              ? { tag: 'None' }
              : { tag: 'Some', value: data.image ?? '' },
        }),
      )
      // The update completes onboarding: the next route guard must read the new session.
      await refreshSession()
      return { name, image: data.image }
    },
  }
}
