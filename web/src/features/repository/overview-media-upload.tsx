import { useUploadConflictDialog } from '#/features/media/upload-conflict-dialog'
import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { HugeiconsIcon } from '@hugeicons/react'
import { toast } from '#/lib/notifications'
import { Spinner } from '#/components/ui/spinner'
import { useEffect, useRef, useState } from 'react'
import FolderOpen from '@hugeicons/core-free-icons/Folder02Icon'
import Upload from '@hugeicons/core-free-icons/Upload01Icon'
import { ContentIcon } from '#/components/content-icon'
import { Button } from '#/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { useMediaUpload } from '#/features/media/media-upload'
import type { MediaCoordinates } from '#/features/media/media-browser'

export function OverviewMediaUpload({
  coordinates,
  label,
  icon,
  path,
  extensions,
}: {
  coordinates: MediaCoordinates
  label: string
  icon?: string
  path: string
  extensions: string[]
}) {
  const { t: _t } = useUiMessages()

  const conflict = useUploadConflictDialog()
  const uploadFiles = useMediaUpload(coordinates.name)
  const input = useRef<HTMLInputElement>(null)
  const mounted = useRef(false)
  const locked = useRef(false)
  const notification = useRef<string | undefined>(undefined)
  // Avoid losing the first file-picker click while the page hydrates.
  const [ready, setReady] = useState(false)
  const [uploading, setUploading] = useState(false)
  useEffect(() => {
    mounted.current = true
    setReady(true)
    return () => {
      mounted.current = false
    }
  }, [])

  async function upload(files: File[]) {
    if (locked.current || !files.length) return
    locked.current = true
    setUploading(true)
    try {
      const id = crypto.randomUUID()
      if (notification.current) toast.dismiss(notification.current)
      notification.current = id
      await uploadFiles({
        resolveConflict: conflict.resolveConflict,
        notificationId: id,
        extensions: extensions.length ? extensions : undefined,
        files,
        path,
        isActive: () => mounted.current,
      })
    } catch {
      // The uploader reports each failed file before it summarizes the batch.
    } finally {
      locked.current = false
      if (mounted.current) setUploading(false)
    }
  }

  return (
    <>
      {conflict.dialog}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            aria-busy={uploading}
            aria-label={_t({ message: `Upload ${label}` })}
            className="max-w-full"
            disabled={!ready || uploading}
            size="sm"
            variant="outline"
            onClick={() => input.current?.click()}
          >
            <ContentIcon
              name={icon}
              fallback={FolderOpen}
              className="size-4 shrink-0"
              data-icon="inline-start"
            />
            <span className="min-w-0 truncate">{label}</span>
            {uploading ? (
              <Spinner aria-hidden="true" data-icon="inline-end" />
            ) : (
              <HugeiconsIcon
                aria-hidden="true"
                icon={Upload}
                data-icon="inline-end"
                className="text-muted-foreground transition-colors group-hover/button:text-foreground group-focus-visible/button:text-foreground"
              />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <UiTrans>Upload files to {label}</UiTrans>
        </TooltipContent>
      </Tooltip>
      <input
        ref={input}
        hidden
        multiple
        type="file"
        accept={extensions.map((value) => `.${value}`).join(',') || undefined}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          void upload(files)
        }}
      />
    </>
  )
}
