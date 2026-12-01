import {
  Trans as UiTrans,
  useLingui as useUiMessages,
} from '@lingui/react/macro'
import { ConfigurationSetup } from './configuration-setup'
import { loadCodeEditor } from '#/features/editor/editor-component-loaders'
import { configurationCompletion } from '#/lib/configuration-completion'
import { useContentDraft } from '#/features/drafts/use-content-draft'
import { useDraftMerge } from '#/features/drafts/use-draft-merge'
import {
  DraftBadge,
  DraftSaveButton,
} from '#/features/drafts/draft-save-button'
import { useUnsavedWarning } from '#/hooks/use-unsaved-warning'
import { FileEditorHistory } from '#/components/file-editor-history'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { EditorSkeleton } from '#/components/editor-skeleton'

import { OperationError } from '#/components/operation-error'
import { ButtonGroup } from '#/components/ui/button-group'
import { validateConfigurationSource } from '#/shared/configuration-source'
import { notifyError, toast } from '#/lib/notifications'
import { some, useRepoView, type EntryId } from '#/place'
import {
  partsText,
  useRepository,
} from '#/features/repository/repository-context'

import { EditorLayout } from '#/components/editor-layout'
import { FileEditorMenu } from '#/components/file-editor-menu'
import {
  RepositoryPageHeader,
  RepositoryPageTitle,
} from '#/components/repository-page-header'

const CodeEditor = lazy(loadCodeEditor)

const CONFIG: EntryId = { tag: 'Config' }
/** `.pages.yml` is stored as the text the user typed. */
const yamlCodec = {
  schema: 'configuration',
  encode: (value: string) => value,
  decode: (text: string) => text,
}

export function ConfigurationPage() {
  const { t: _t } = useUiMessages()
  useEffect(() => {
    void loadCodeEditor().catch(() => {})
  }, [])
  const { owner, repo, branch, canViewGitHub } = useRepository()
  const view = useRepoView('configuration', { branch })
  const mirror = view.status === 'ready' ? view.value : undefined
  const initialValue = useMemo(
    () => (mirror ? partsText(mirror.text) : ''),
    [mirror],
  )

  const draft = useContentDraft({
    branch,
    entryId: CONFIG,
    view: mirror?.draft,
    initialValue,
    initialSha: (mirror && some(mirror.sha)?.hex) ?? null,
    codec: yamlCodec,
    title: 'Configuration',
  })
  const source = draft.value
  const merge = useDraftMerge(draft.session, 'Configuration')
  const setSource = draft.setValue
  const sha = draft.baseSha
  const [submitting, setSubmitting] = useState(false)
  const saving = submitting || draft.phase === 'saving' || merge.loading
  const error = merge.error
  const diagnostics = useMemo(
    () => (draft.ready ? validateConfigurationSource(source).diagnostics : []),
    [draft.ready, source],
  )
  const errors = diagnostics.filter(
    (diagnostic) => diagnostic.severity === 'error',
  )
  const dirty = draft.dirty
  useUnsavedWarning(dirty || saving)

  async function save() {
    if (errors.length || !draft.session || !draft.ready || saving) return
    merge.clearError()
    setSubmitting(true)
    try {
      await draft.save()
      toast.success(_t({ message: 'Configuration saved' }))
    } catch (cause) {
      if (!draft.reportSaveError(cause))
        notifyError(
          cause,
          _t({
            message: 'Could not update configuration. Your draft is retained.',
          }),
        )
    } finally {
      setSubmitting(false)
    }
  }

  const controls = (
    <>
      <DraftBadge draft={draft} busy={saving} />
      <DraftSaveButton
        draft={draft}
        busy={saving}
        invalid={errors.length > 0}
        onSave={() => void save()}
      />
      <ButtonGroup
        aria-label={_t({ message: 'History and entry actions' })}
        className="empty:hidden"
      >
        {sha ? (
          <FileEditorHistory key={`${branch}:${sha}`} path=".pages.yml" />
        ) : null}
        <FileEditorMenu
          disabled={saving}
          href={
            canViewGitHub && sha
              ? `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${encodeURIComponent(branch)}/.pages.yml`
              : undefined
          }
        />
      </ButtonGroup>
    </>
  )

  return (
    <EditorLayout
      header={
        <RepositoryPageHeader actions={controls}>
          <RepositoryPageTitle>
            <UiTrans>Configuration</UiTrans>
          </RepositoryPageTitle>
        </RepositoryPageHeader>
      }
    >
      <OperationError
        error={error}
        title={_t({ message: 'Could not review changes' })}
        fallback={_t({
          message:
            'Could not load the latest configuration. Your draft is retained.',
        })}
      />
      {merge.dialog}
      {!draft.ready && draft.error ? (
        <OperationError
          error={draft.error}
          title={_t({ message: 'Draft needs attention' })}
          fallback={_t({
            message:
              'Could not restore or save this draft. Keep this editor open.',
          })}
        />
      ) : !draft.ready ? (
        <EditorSkeleton
          label={_t({ message: 'Loading configuration' })}
          className="rounded-xl"
        />
      ) : (
        <Suspense
          fallback={
            <EditorSkeleton
              label={_t({ message: 'Loading configuration' })}
              className="rounded-xl"
            />
          }
        >
          {!sha ? <ConfigurationSetup /> : null}
          <CodeEditor
            placeholder={_t({
              message:
                'media: media\ncontent:\n  - name: posts\n    type: collection\n    path: content/posts',
            })}
            format="yaml"
            extraExtension={configurationCompletion}
            diagnostics={diagnostics}
            label={_t({ message: 'Configuration' })}
            value={source}
            className="rounded-xl bg-card [&_.cm-editor]:px-4! [&_.cm-editor]:py-3! [&_.cm-line]:px-0!"
            onChange={setSource}
          />
        </Suspense>
      )}
    </EditorLayout>
  )
}
