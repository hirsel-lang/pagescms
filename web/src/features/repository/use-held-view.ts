// A paged or searched view changes its arguments on every keystroke or page; until the new
// subscription has its first image the page keeps showing the last one it had.
import { useState } from 'react'
import type { Frozen, Refusal, ViewState } from '#/place'

export interface HeldView<V> {
  /** The current image, or the last one while the next is pending. */
  value: Frozen<V> | undefined
  /** The arguments changed and the new image has not arrived. */
  fetching: boolean
  /** The view refused or ended; `value` is then the last image, possibly out of date. */
  refusal: Frozen<Refusal> | 'ended' | undefined
}

export function useHeldView<V>(view: ViewState<V>): HeldView<V> {
  const [held, setHeld] = useState<Frozen<V> | undefined>(undefined)
  if (view.status === 'ready' && view.value !== held) setHeld(view.value)
  return {
    value: view.status === 'ready' ? view.value : held,
    fetching: view.status === 'pending',
    refusal:
      view.status === 'refused'
        ? view.refusal
        : view.status === 'ended'
          ? 'ended'
          : undefined,
  }
}
