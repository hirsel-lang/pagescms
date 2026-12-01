// Media images in the editing and display DOM (docs/DESIGN.md §5.4, D7). Bytes stream from the
// Directory's preview route: a stable, session-authorized URL whose ETag is the blob sha, so an
// image needs no lease. `revision` (the blob sha the listing shows) makes a changed file a new URL.
import { mediaAssetUrl } from '#/lib/media-assets'
import type { MediaVariant } from '#/lib/media-variants'

export interface MediaImageInput {
  owner: string
  repo: string
  branch: string
  name: string
  path: string
  variant?: MediaVariant
  revision?: string | null
}
export interface MediaImageState {
  source: string | null
  loaded: boolean
  loading: boolean
  failed: boolean
}

/** The preview route's URL for `input`. Never put it in saved content. */
export function mediaPreviewUrl(input: MediaImageInput) {
  const query = new URLSearchParams()
  if (input.variant && input.variant !== 'original')
    query.set('variant', input.variant)
  if (input.revision) query.set('revision', input.revision)
  const search = query.toString()
  return `${mediaAssetUrl(input)}${search ? `?${search}` : ''}`
}

const visibility = new Map<Element, (visible: boolean) => void>()
let observer: IntersectionObserver | undefined
export function observeMediaVisibility(
  element: Element,
  callback: (visible: boolean) => void,
) {
  if (typeof IntersectionObserver === 'undefined') {
    callback(true)
    return () => {}
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        visibility.get(entry.target)?.(entry.isIntersecting)
    },
    { rootMargin: '256px' },
  )
  visibility.set(element, callback)
  observer.observe(element)
  return () => {
    visibility.delete(element)
    observer?.unobserve(element)
    if (!visibility.size) {
      observer?.disconnect()
      observer = undefined
    }
  }
}

/** Loads `input` into `image` once it is near the viewport; a failed load is retried once. */
export function bindMediaImage(
  input: MediaImageInput,
  image: HTMLImageElement,
  changed: (state: MediaImageState) => void = () => {},
) {
  const url = mediaPreviewUrl(input)
  let active = true
  let loaded = image.complete && image.naturalWidth > 0
  let failed = false
  let attempts = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  const emit = (loading = false) => {
    if (active)
      changed({ source: image.getAttribute('src'), loaded, failed, loading })
  }
  const load = () => {
    loaded = false
    failed = false
    // A retry after a failure must not reuse the browser's failed response.
    image.src = attempts
      ? `${url}${url.includes('?') ? '&' : '?'}retry=${attempts}`
      : url
    emit(true)
  }
  const onLoad = () => {
    loaded = true
    failed = false
    clearTimeout(retryTimer)
    emit()
  }
  const onError = () => {
    loaded = false
    failed = true
    if (attempts++ < 1) {
      emit(true)
      retryTimer = setTimeout(load, 500)
    } else emit()
  }
  image.referrerPolicy = 'no-referrer'
  image.loading = 'lazy'
  image.addEventListener('load', onLoad)
  image.addEventListener('error', onError)
  let started = false
  const stopVisibility = observeMediaVisibility(image, (visible) => {
    if (!visible || started) return
    started = true
    if (loaded && image.getAttribute('src') === url) emit()
    else load()
  })
  return {
    destroy: () => {
      active = false
      clearTimeout(retryTimer)
      stopVisibility()
      image.removeEventListener('load', onLoad)
      image.removeEventListener('error', onError)
    },
    retry: () => {
      attempts = 1
      clearTimeout(retryTimer)
      load()
    },
  }
}
