import { initializeStructuredContent } from '#/lib/field-values'
import { isContentField } from '#/lib/content-field'
import type { JsonValue } from '#/shared/json'
import type { Settled } from '@hirsel/react'
import type { DraftKey, Patch, Refusal } from '#/place'
import { DraftFailureError, DraftRefusedError } from './draft-session'
import { newDraftId, textPatches } from './draft-text'

/** What a create form needs of a collection listing. */
export interface CreationCollection {
  fields?: unknown
  i18n?: { scheme: string } | null
  localized?: boolean
  list?: boolean
}

/** What a duplicate needs of the entry it copies. */
export interface DuplicatedEntry {
  sha: string | null
  mode: string
  source?: string
  content?: unknown
}

export function collectionCreationDraft(collection: CreationCollection) {
  const fields = Array.isArray(collection.fields)
    ? collection.fields.filter(isContentField)
    : []
  const localized = collection.i18n?.scheme === 'fields' && collection.localized
  const content = localized
    ? {}
    : collection.list
      ? ([] as JsonValue[])
      : initializeStructuredContent(fields)
  const schema = collection.i18n
    ? {
        fields: collection.fields,
        i18n: collection.i18n,
        localized: collection.localized,
      }
    : (collection.fields ?? [])
  return { initialValue: { content, source: '', filename: '' }, fields, schema }
}

/**
 * How a create page stores its form: the whole form as JSON, since the entry has no file yet.
 * `schema` changes with the collection's fields, which starts a fresh session.
 */
export function creationCodec<T>(schema: unknown) {
  return {
    schema: JSON.stringify(schema),
    encode: (value: T) => JSON.stringify(value),
    decode: (text: string) => JSON.parse(text) as T,
  }
}

/**
 * Stores a copy of `entry` as the draft of a new entry (`EntryId.New`) and answers the create
 * page's address for it. The draft is the Repo's, so the copy also opens on another device.
 */
export async function duplicateEntryDraft(
  entry: DuplicatedEntry,
  collection: CreationCollection,
  target: { branch: string; name: string },
  put: (args: {
    key: DraftKey
    expected_rev: bigint
    patch: Patch
  }) => Promise<Settled<bigint, Refusal>>,
  createHref: string,
) {
  if (!entry.sha) throw new Error('File not found')
  const { initialValue } = collectionCreationDraft(collection)
  const value =
    entry.mode === 'raw'
      ? { ...initialValue, source: entry.source }
      : { ...initialValue, content: entry.content }
  const id = newDraftId()
  const key: DraftKey = {
    branch: target.branch,
    entry_id: { tag: 'New', values: [target.name, id] },
  }
  for (const patch of textPatches(JSON.stringify(value))) {
    const stored = await put({ key, expected_rev: 0n, patch })
    if (!stored.ok)
      throw stored.refusal
        ? new DraftRefusedError(stored.refusal)
        : new DraftFailureError(stored.failure)
  }
  const url = new URL(createHref, window.location.origin)
  url.searchParams.set('draft', id)
  return url.pathname + url.search
}
