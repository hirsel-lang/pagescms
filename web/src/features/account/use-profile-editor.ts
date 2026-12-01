import { useLingui as useUiMessages } from '@lingui/react/macro'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast, notifyError } from '#/lib/notifications'
import { createProfileEditor } from './profile-editor'
import { useProfileUpdate } from './use-profile-update'

export function useProfileEditor(user: {
  id: string
  name: string
  image: string | null
}) {
  const { t: _t } = useUiMessages()

  const { mutateAsync } = useProfileUpdate()
  // The picture the Directory holds, for a save that leaves it out.
  const image = useRef(user.image)
  image.current = user.image
  const save = (update: Parameters<typeof mutateAsync>[0]) =>
    mutateAsync(update).then((saved) => ({
      name: saved.name,
      image: saved.image === undefined ? image.current : saved.image,
    }))
  // One editor per page: a session that ends sends the tab to sign-in (`useAuthentication`).
  const [controller] = useState(() =>
    createProfileEditor({
      accountId: user.id,
      profile: { name: user.name, image: user.image },
      active: () => true,
      save,
      notify: (notice) => {
        const id = `account-profile-${user.id}-${notice.field}`
        if (notice.type === 'success')
          toast.success(_t({ message: 'Profile updated' }), { id })
        else
          notifyError(
            notice.error,
            notice.field === 'name'
              ? _t({ message: 'Could not save your name. Try again.' })
              : _t({ message: 'Could not save your picture. Try again.' }),
            {
              id,
              action: notice.retry
                ? { label: _t({ message: 'Retry' }), onClick: notice.retry }
                : undefined,
            },
          )
      },
    }),
  )
  controller.setSave(save)
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  )
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  useEffect(() => {
    controller.sync({ name: user.name, image: user.image })
  }, [controller, user.name, user.image])
  return { ...state, ready, ...controller }
}
