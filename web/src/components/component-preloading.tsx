import { useEffect } from 'react'
import { useRouter } from '@tanstack/react-router'
import {
  preloadDestination,
  startComponentPreloading,
} from '#/lib/component-preloading'
import { preloadEditorComponents } from '#/features/editor/editor-component-loaders'

export default function ComponentPreloading() {
  const router = useRouter()
  useEffect(
    () =>
      startComponentPreloading((url, intent) =>
        preloadDestination(router, url, intent, {
          editor: preloadEditorComponents,
        }),
      ),
    [router],
  )
  return null
}
