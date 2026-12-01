import {
  useLingui as useUiMessages,
  Trans as UiTrans,
} from '@lingui/react/macro'

import { HugeiconsIcon } from '@hugeicons/react'
import { useLocaleSelection } from '#/features/editor/locale-selection'
import { LocaleContext, LocaleMenu } from '#/features/editor/locale-context'
import {
  copyLocale,
  removeLocale,
  issueLocale,
  hasLocaleData,
} from '#/lib/i18n-values'
import X from '@hugeicons/core-free-icons/XIcon'
import {
  FieldValidationProvider,
  useFieldValidation,
} from '#/features/editor/fields/field-validation'
import { getEntryTitle } from '#/features/editor/entry-title'
import { useCommitMessage } from '#/features/editor/commit-message-dialog'
import { useUnsavedWarning } from '#/hooks/use-unsaved-warning'
import {
  useContentDraft,
  useCreationId,
} from '#/features/drafts/use-content-draft'
import {
  maybe,
  some,
  usePendingRepoCalls,
  useRepoView,
  type EntryId,
} from '#/place'
import {
  DraftBadge,
  DraftSaveButton,
} from '#/features/drafts/draft-save-button'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'

import { StructuredContentField } from '#/components/structured-content-field'
import { ContentEntryFieldsSkeleton } from '#/components/content-entry-skeleton'
import { isContentField } from '#/lib/content-field'
import { Button } from '#/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { buildEntryBreadcrumb } from '#/features/editor/entry-breadcrumb'
import { EntryPageHeader } from '#/features/editor/entry-page-header'
import type {
  CollectionMedia,
  CollectionSchema,
} from '#/features/collections/collection-data'
import { creationTarget, serializeEntry } from '#/features/content/entry-data'
import { useRepository } from '#/features/repository/repository-context'
import { useRepoOperation } from '#/features/repository/use-repo-operation'
import { textPatches } from '#/features/drafts/draft-text'
import { notifyError } from '#/lib/notifications'
import {
  collectionCreationDraft,
  creationCodec,
} from '#/features/drafts/collection-creation'

import type { JsonObject, JsonValue } from '#/shared/json'

interface CollectionEntryCreatorProps {
  coordinates: {
    owner: string
    repo: string
    branch: string
    name: string
  }
  initial: { collection: CollectionSchema; media: CollectionMedia }
  parent?: string
}

export function CollectionEntryCreator({
  coordinates,
  initial,
  parent,
}: CollectionEntryCreatorProps) {
  const { t: remainingT } = useUiMessages()

  const { t: _t } = useUiMessages()

  const router = useRouter()
  const { configuration } = useRepository()
  const put = useRepoOperation('draft.put')
  const create = useRepoOperation('entry.create')
  const commitMessage = useCommitMessage(initial.collection.allowCustomMessage)
  const { fields, schema, initialValue } = useMemo(
    () =>
      collectionCreationDraft({
        ...initial.collection,
        list: Boolean(initial.collection.list),
      }),
    [initial.collection],
  )

  const [messagePending, setMessagePending] = useState(false)
  const requestLock = useRef(false)
  const collectionHref = `/github/${encodeURIComponent(coordinates.owner)}/${encodeURIComponent(coordinates.repo)}/${encodeURIComponent(coordinates.branch)}/collection/${encodeURIComponent(coordinates.name)}`
  const [locale, setLocale] = useState(
    initial.collection.locale ?? initial.collection.i18n?.default ?? '',
  )
  const localizationSchema = {
    i18n: initial.collection.i18n,
    fields,
    localized: initial.collection.localized,
    list: initial.collection.list,
  }
  const creationParent = parent || initial.collection.path
  const creationId = useCreationId(true)
  const entryId = useMemo<EntryId | undefined>(
    () =>
      creationId
        ? { tag: 'New', values: [coordinates.name, creationId] }
        : undefined,
    [coordinates.name, creationId],
  )
  const stored = useRepoView('entry.read', {
    branch: coordinates.branch,
    entry_id: entryId ?? { tag: 'New', values: [coordinates.name, ''] },
  })
  const codec = useMemo(
    () => creationCodec<typeof initialValue>(schema),
    [schema],
  )
  const draft = useContentDraft({
    branch: coordinates.branch,
    entryId,
    view: entryId && stored.status === 'ready' ? stored.value.draft : undefined,
    codec,
    initialValue,
    initialSha: null,
    title: (value) =>
      fields.length
        ? getEntryTitle({
            content: value.content,
            filename: value.filename || remainingT({ message: 'New entry' }),
            primaryField: initial.collection.primaryField,
            schema: initial.collection,
          })
        : value.filename || initial.collection.label,
  })
  const draftValue = draft.value
  const { content, source, filename } = draftValue
  const setContent = (
    value:
      | JsonObject
      | JsonValue[]
      | ((current: JsonObject | JsonValue[]) => JsonObject | JsonValue[]),
  ) =>
    draft.setValue((current) => ({
      ...current,
      content: typeof value === 'function' ? value(current.content) : value,
    }))
  const setSource = (value: string) =>
    draft.setValue((current) => ({ ...current, source: value }))
  const setFilename = (value: string) =>
    draft.setValue((current) => ({ ...current, filename: value }))
  // A create this tab sent for the draft, from this page or one left before it was answered.
  const creating = usePendingRepoCalls('entry.create').find(
    (call) =>
      call.key.branch === coordinates.branch &&
      call.key.entry_id.tag === 'New' &&
      call.key.entry_id.values[1] === creationId,
  )?.path
  const created = useRef<string | undefined>(undefined)
  if (creating !== undefined) created.current = creating
  const storedDraft =
    stored.status === 'ready' ? some(stored.value.draft) : undefined
  // Answered while this page was open, and the Repo dropped the draft it committed: open the
  // entry. The page that sent the create does this itself when it is still the one shown.
  useEffect(() => {
    const path = created.current
    if (creating !== undefined || path === undefined || create.busy) return
    if (stored.status !== 'ready' || storedDraft !== undefined) return
    created.current = undefined
    void router.navigate({
      href: `${collectionHref}/entry/${path.split('/').map(encodeURIComponent).join('/')}${locale ? '?locale=' + encodeURIComponent(locale) : ''}`,
    })
  })
  const saving = messagePending || create.busy || creating !== undefined
  useUnsavedWarning(draft.dirty || saving)
  const [error, setError] = useState<unknown>(null)
  const validation = useFieldValidation(
    fields,
    initial.media,
    initial.collection.list,
    error,
    initial.collection.i18n?.scheme === 'fields'
      ? localizationSchema
      : undefined,
  )
  const breadcrumb = buildEntryBreadcrumb({
    creationParent,
    currentLabel: remainingT({ message: 'New entry' }),
    groupTrail: initial.collection.groupTrail,
    rootPath: initial.collection.rootPath,
    schemaLabel: initial.collection.label,
    schemaType: 'collection',
  })

  async function createEntry() {
    if (requestLock.current || saving || !draft.session || !entryId) return
    if (
      fields.length &&
      !validation.validate(draft.session.getSnapshot().value.content)
    )
      return
    requestLock.current = true
    setMessagePending(true)
    setError(null)
    const session = draft.session
    const origin = router.state.location.href
    const key = { branch: coordinates.branch, entry_id: entryId }
    /** The revision holding the file text while the form is not stored back. */
    let fileRev: bigint | undefined
    // The draft holds the file text from the first put until the create lands or the form is
    // stored back: the form keeps showing what was typed.
    const release = session.hold()
    try {
      const message = await commitMessage.request()
      if (message === null) return
      await session.flush()
      const submitted = session.getSnapshot().value
      if (fields.length && !validation.validate(submitted.content)) return
      const schema = initial.collection.schema
      const target = creationTarget(
        schema,
        creationParent,
        locale,
        initial.collection.filenameField
          ? { filename: submitted.filename }
          : { content: fields.length ? submitted.content : {} },
      )
      const text = fields.length
        ? serializeEntry(
            configuration ?? {},
            schema,
            submitted.content,
            undefined,
          )
        : submitted.source
      // The Repo commits the draft's text: store the file over the form, then create from it.
      const failureMessage = _t({ message: 'Could not create the entry.' })
      let rev = session.getSnapshot().rev
      for (const patch of textPatches(text))
        rev = await put.run(
          { key, expected_rev: rev, patch },
          { failureMessage },
        )
      fileRev = rev
      const { path } = await create.run(
        { key, rev, ...target, message: maybe(message || undefined) },
        {
          failureMessage,
          successMessage: _t({ message: 'File created' }),
        },
      )
      fileRev = undefined
      if (router.state.location.href === origin)
        await router.navigate({
          href: `${collectionHref}/entry/${path.split('/').map(encodeURIComponent).join('/')}${locale ? '?locale=' + encodeURIComponent(locale) : ''}`,
        })
    } catch (cause) {
      setError(cause)
      validation.accept(cause)
      if (!(cause instanceof Error && 'refusal' in cause))
        notifyError(cause, _t({ message: 'Could not create the entry.' }))
    } finally {
      // A refused create leaves the form stored as it was typed.
      if (fileRev !== undefined) {
        let rev = fileRev
        for (const patch of textPatches(
          session.codec.encode(session.getSnapshot().value),
        ))
          rev = await put
            .run(
              { key, expected_rev: rev, patch },
              { failureMessage: _t({ message: 'Could not store the draft.' }) },
            )
            .catch(() => rev)
      }
      release()
      requestLock.current = false
      setMessagePending(false)
    }
  }

  const availableLocales =
    initial.collection.i18n?.scheme === 'fields'
      ? initial.collection.i18n.locales
          .filter((item) =>
            hasLocaleData(localizationSchema, content, item.code),
          )
          .map((item) => item.code)
      : []
  const localeSelection = useLocaleSelection({
    locale,
    locales: initial.collection.i18n?.locales ?? [],
    available: availableLocales,
    ready: draft.ready,
    onSelect: setLocale,
    onStart:
      initial.collection.i18n?.scheme === 'fields'
        ? (target, copy) => {
            if (copy)
              setContent((current) =>
                hasLocaleData(localizationSchema, current, target)
                  ? current
                  : (copyLocale(
                      localizationSchema,
                      current,
                      locale,
                      target,
                      true,
                    ) as typeof current),
              )
          }
        : undefined,
  })

  return (
    <form
      className="-m-4 md:-m-6"
      onSubmit={(event) => {
        event.preventDefault()
        void createEntry()
      }}
    >
      {localeSelection.dialog}
      <EntryPageHeader
        collectionHref={collectionHref}
        locale={locale || undefined}
        segments={breadcrumb}
        status={<DraftBadge draft={draft} busy={saving} />}
        actions={
          <>
            {initial.collection.i18n?.scheme === 'fields' ? (
              <LocaleMenu
                locale={locale}
                locales={initial.collection.i18n.locales}
                copySources={availableLocales}
                ready={draft.ready}
                onSelect={localeSelection.select}
                onRemove={() =>
                  setContent(
                    (current) =>
                      removeLocale(
                        localizationSchema,
                        current,
                        locale,
                      ) as typeof current,
                  )
                }
                errors={[
                  ...new Set(
                    validation.issues
                      .map((issue) =>
                        issueLocale(localizationSchema, content, issue.path),
                      )
                      .filter((code): code is string => Boolean(code)),
                  ),
                ]}
                onCopy={(sourceLocale, replace) =>
                  setContent(
                    (current) =>
                      copyLocale(
                        localizationSchema,
                        current,
                        sourceLocale,
                        locale,
                        replace,
                      ) as typeof current,
                  )
                }
              />
            ) : initial.collection.i18n ? (
              <span className="text-sm text-muted-foreground">
                {
                  initial.collection.i18n.locales.find(
                    (item) => item.code === locale,
                  )?.label
                }
              </span>
            ) : null}
            <Button
              aria-label={_t({ message: 'Cancel' })}
              className="max-md:size-8 max-md:p-0"
              type="button"
              variant="outline"
              onClick={() =>
                void router.navigate({
                  href:
                    collectionHref +
                    (locale ? '?locale=' + encodeURIComponent(locale) : ''),
                })
              }
            >
              <HugeiconsIcon
                aria-hidden="true"
                icon={X}
                className="md:hidden"
              />
              <span className="hidden md:inline">
                <UiTrans>Cancel</UiTrans>
              </span>
            </Button>
            <DraftSaveButton
              draft={draft}
              busy={saving}
              label={_t({ message: 'Create entry' })}
              requireChanges={false}
              onSave={() => void createEntry()}
            />
          </>
        }
      />
      <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
        {commitMessage.dialog}
        {draft.ready ? (
          <LocaleContext.Provider
            value={
              initial.collection.i18n?.scheme === 'fields'
                ? {
                    locale,
                    locales: initial.collection.i18n.locales,
                    defaultLocale: initial.collection.i18n.default,
                    onSelect: localeSelection.select,
                  }
                : null
            }
          >
            <FieldValidationProvider validation={validation}>
              <FieldGroup ref={validation.root}>
                <FieldError errors={validation.unrenderedIssues} />
                {initial.collection.filenameField ? (
                  <Field>
                    <FieldLabel htmlFor="new-entry-filename">
                      <UiTrans>Filename</UiTrans>
                    </FieldLabel>
                    <Input
                      autoFocus
                      disabled={saving}
                      id="new-entry-filename"
                      required
                      value={filename}
                      onChange={(event) => setFilename(event.target.value)}
                    />
                  </Field>
                ) : null}

                {fields.length ? (
                  initial.collection.localized ? (
                    <StructuredContentField
                      field={{
                        name: 'translations',
                        label: false,
                        type: 'object',
                        fields,
                        localized: true,
                        ...(initial.collection.list
                          ? { list: initial.collection.list }
                          : {}),
                      }}
                      inheritedReadonly={saving}
                      referenceContext={{
                        ...coordinates,
                        media: initial.media,
                        locale,
                      }}
                      value={content}
                      onChange={(value) =>
                        setContent(isContentField(value) ? value : {})
                      }
                    />
                  ) : initial.collection.list ? (
                    <StructuredContentField
                      field={{
                        name: 'items',
                        label: false,
                        type: 'object',
                        fields,
                        list: initial.collection.list,
                      }}
                      inheritedReadonly={saving}
                      referenceContext={{
                        ...coordinates,
                        media: initial.media,
                        locale,
                      }}
                      value={content}
                      onChange={(value) => {
                        setContent(Array.isArray(value) ? value : [])
                      }}
                    />
                  ) : (
                    fields.map((field) => {
                      const name = String(field.name)
                      return (
                        <StructuredContentField
                          field={field}
                          key={name}
                          inheritedReadonly={saving}
                          referenceContext={{
                            ...coordinates,
                            locale,
                            media: initial.media,
                          }}
                          value={
                            Array.isArray(content) ? undefined : content[name]
                          }
                          onChange={(value: JsonValue | undefined) => {
                            setContent((current) => {
                              const next = Array.isArray(current)
                                ? {}
                                : { ...current }
                              if (value === undefined) delete next[name]
                              else next[name] = value
                              return next
                            })
                          }}
                        />
                      )
                    })
                  )
                ) : (
                  <Field>
                    <FieldLabel htmlFor="new-entry-content">
                      <UiTrans>Content</UiTrans>
                    </FieldLabel>
                    <Textarea
                      autoFocus={!initial.collection.filenameField}
                      className="min-h-[calc(100vh-17rem)] font-mono"
                      id="new-entry-content"
                      disabled={saving}
                      value={source}
                      onChange={(event) => setSource(event.target.value)}
                    />
                  </Field>
                )}
              </FieldGroup>
            </FieldValidationProvider>
          </LocaleContext.Provider>
        ) : (
          <ContentEntryFieldsSkeleton
            fields={
              initial.collection.list || initial.collection.localized
                ? undefined
                : [
                    ...(initial.collection.filenameField
                      ? [
                          {
                            name: 'filename',
                            label: _t({ message: 'Filename' }),
                          },
                        ]
                      : []),
                    ...(fields.length
                      ? fields
                      : [
                          {
                            name: 'content',
                            type: 'text',
                            label: _t({ message: 'Content' }),
                          },
                        ]),
                  ]
            }
          />
        )}
      </div>
    </form>
  )
}
