// A collection as the page shows it (docs/DESIGN.md §5.3): the schema's presentation from the
// configuration the layout holds, and one page of the Repo's `collection` view as rows. The
// view's `entries` rows carry the listing fields the configuration names as `(path, value)`
// cells; a row is rebuilt into the nested value the table's columns read.
import { collectionPresentation } from '#/shared/collection-presentation'
import {
  collectionDirectoryPath,
  configuredMediaSchemas,
  findContentSchema,
} from '#/shared/configuration-content'
import { isRecord } from '#/shared/json'
import { canonicalEntryPath } from '#/lib/i18n'
import { getContentPrimaryField } from '#/lib/content-filename'
import { allowsCustomCommitMessage } from '#/lib/commit-message'
import { some } from '#/place'
import type {
  CollectionItem as ViewItem,
  EntryOps,
  EntryRow,
  FieldValue,
  Frozen,
} from '#/place'
import type { JsonValue } from '#/shared/json'

export type CollectionItem =
  | { type: 'dir'; name: string; path: string; parentPath: string }
  | {
      type: 'file'
      sha: string | null
      name: string
      path: string
      parentPath: string
      isNode: boolean
      locale?: string
      fields: JsonValue
    }

export type CollectionSchema = NonNullable<ReturnType<typeof collectionSchema>>
export type CollectionMedia = ReturnType<typeof configuredMediaSchemas>

/**
 * The collection `name` as `.pages.yml` describes it, at `folder` and `locale`, with its
 * operations narrowed to what the caller's `role` allows.
 */
export function collectionSchema(
  configuration: Record<string, unknown>,
  name: string,
  folder: string | undefined,
  locale: string | undefined,
  role: Frozen<EntryOps>,
) {
  const schema = findContentSchema(configuration, name)
  if (!schema || schema.type !== 'collection') return
  const presentation = collectionPresentation(configuration, schema)
  const configured = presentation.operations
  return {
    ...presentation,
    operations: {
      create: configured.create && role.create,
      rename: configured.rename && role.rename,
      delete: configured.delete && role.delete,
    },
    locale: locale ?? presentation.i18n?.default ?? null,
    localized: schema.localized === true,
    allowCustomMessage: allowsCustomCommitMessage(configuration, schema),
    primaryField: getContentPrimaryField(schema),
    path: collectionDirectoryPath(schema, folder),
    extension: typeof schema.extension === 'string' ? schema.extension : null,
    filename: typeof schema.filename === 'string' ? schema.filename : null,
    fields: (Array.isArray(schema.fields) ? schema.fields : []) as JsonValue,
    list: schema.list ? (schema.list as JsonValue) : null,
    filenameField:
      schema.filenameField === true || schema.filenameField === 'create',
    view: (isRecord(schema.view) ? schema.view : {}) as JsonValue,
    editable: role.update ? undefined : (false as const),
    schema,
  }
}

export function fieldJson(value: Frozen<FieldValue>): JsonValue {
  switch (value.tag) {
    case 'Null':
      return null
    case 'Int':
      return Number(value.value)
    case 'Many':
      return value.value.map(fieldJson)
    default:
      return value.value
  }
}

/** A row's `(path, value)` cells as the nested value they were read from. */
export function rowFields(row: Frozen<EntryRow>): Record<string, JsonValue> {
  const fields: Record<string, JsonValue> = {}
  for (const cell of row.fields) {
    const segments = cell.name.split('.')
    let target = fields
    for (const segment of segments.slice(0, -1)) {
      const next = target[segment]
      target = (isRecord(next) ? next : (target[segment] = {})) as Record<
        string,
        JsonValue
      >
    }
    target[segments.at(-1)!] = fieldJson(cell.value)
  }
  return fields
}

function nodeFilename(collection: CollectionSchema) {
  const view = isRecord(collection.view) ? collection.view : {}
  const node = isRecord(view.node) ? view.node : undefined
  return typeof node?.filename === 'string' && node.filename
    ? node.filename
    : undefined
}

function parentOf(path: string) {
  const separator = path.lastIndexOf('/')
  return separator === -1 ? '' : path.slice(0, separator)
}

/** The rows of one page, and the paths whose listing fields did not parse. */
export function collectionRows(
  collection: CollectionSchema,
  items: readonly Frozen<ViewItem>[],
) {
  const node = nodeFilename(collection)
  const files = collection.i18n?.scheme === 'files'
  const parseErrorPaths: string[] = []
  const contents = items.map((item): CollectionItem => {
    if (item.tag === 'Dir') {
      const path = item.value
      return {
        type: 'dir',
        name: path.slice(path.lastIndexOf('/') + 1),
        path,
        parentPath: parentOf(path),
      }
    }
    const [path, row] = item.values
    if (some(row.parse_error) !== undefined) parseErrorPaths.push(path)
    const canonical = files ? canonicalEntryPath(collection.schema, path) : path
    const parentPath = parentOf(canonical)
    const name = path.slice(path.lastIndexOf('/') + 1)
    const fields: Record<string, JsonValue> = { name, ...rowFields(row) }
    return {
      type: 'file',
      sha: row.sha.hex,
      name,
      path,
      parentPath,
      isNode:
        canonical.slice(canonical.lastIndexOf('/') + 1) === node &&
        parentPath !== collection.path,
      ...(files && collection.locale ? { locale: collection.locale } : {}),
      fields,
    }
  })
  return { contents, parseErrorPaths }
}
