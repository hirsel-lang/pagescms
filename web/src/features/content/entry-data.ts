// An entry or file as the editor shows it (docs/DESIGN.md §5.3, D6): the Repo's `entry` and
// `file` views carry the mirror's text, and the browser parses it against `.pages.yml` as the
// upstream server did. A draft is stored as the text the SPA would commit, so the codec here is
// the save path (field transforms, unmanaged keys kept, serialization) and its inverse.
import {
  contentI18n,
  canonicalEntryPath,
  localizedPath,
  parseLocalizedPath,
} from '#/lib/i18n'
import { schemaActions } from '#/lib/actions'
import { resolveContentOperations } from '#/lib/content-operations'
import { allowsCustomCommitMessage } from '#/lib/commit-message'
import {
  filenameTemplatePath,
  getContentPrimaryField,
} from '#/lib/content-filename'
import {
  projectContentFields,
  transformContentFields,
} from '#/lib/content-field-values'
import { transformMediaFieldValues } from '#/lib/media-field-values'
import {
  preserveUnmanagedDocument,
  projectLocale,
  transformLocalizedDocument,
} from '#/lib/i18n-values'
import {
  initializeStructuredContent,
  sanitizeStructuredContent,
} from '#/lib/field-values'
import {
  contentFormats,
  parseContent,
  serializeContent,
  type ContentFormat,
  type FrontmatterDelimiters,
} from '#/shared/content-serialization'
import {
  collectionDirectoryPath,
  configuredMediaSchemas,
  type ContentSchema,
} from '#/shared/configuration-content'
import {
  filenamePathIssue,
  generateContentFilename,
} from '#/lib/content-filename'
import { getConfigurationNavigationGroupTrail } from '#/shared/configuration-navigation'
import { getGitFileName, normalizeGitPath } from '#/shared/git-path'
import { getFileExtension } from '#/lib/file-types'
import { toJsonObject, toJsonValue } from '#/shared/json'
import type { JsonObject, JsonValue } from '#/shared/json'

type Media = ReturnType<typeof configuredMediaSchemas>

function format(schema: ContentSchema): ContentFormat | undefined {
  return typeof schema.format === 'string' &&
    contentFormats.has(schema.format as ContentFormat)
    ? (schema.format as ContentFormat)
    : undefined
}

function serialization(schema: ContentSchema) {
  return {
    format: format(schema),
    delimiters: schema.delimiters as FrontmatterDelimiters | undefined,
  }
}

function schemaFields(schema: ContentSchema): unknown[] {
  return Array.isArray(schema.fields) ? schema.fields : []
}

function structured(schema: ContentSchema) {
  return schemaFields(schema).length > 0 && format(schema) !== undefined
}

function metadata(
  configuration: Record<string, unknown>,
  schema: ContentSchema,
  path: string,
) {
  const i18n = contentI18n(schema)
  return {
    schemaName: schema.name,
    label:
      typeof schema.label === 'string' && schema.label
        ? schema.label
        : schema.name,
    i18n: i18n ?? null,
    localized: schema.localized === true,
    locale: parseLocalizedPath(schema, path)?.locale ?? i18n?.default ?? null,
    translations:
      i18n?.scheme === 'files'
        ? i18n.locales.map((locale) => ({
            ...locale,
            path: localizedPath(
              schema,
              canonicalEntryPath(schema, path),
              locale.code,
            ),
          }))
        : [],
    allowCustomMessage: allowsCustomCommitMessage(configuration, schema),
    schemaType: typeof schema.type === 'string' ? schema.type : 'file',
    rootPath: normalizeGitPath(String(schema.path ?? '')),
    filename: getGitFileName(path),
    primaryField: getContentPrimaryField(schema),
    groupTrail: getConfigurationNavigationGroupTrail(
      configuration,
      schema.name,
    ),
    operations: resolveContentOperations({ schema }),
    actionContextType:
      schema.type === 'collection' ? ('entry' as const) : ('file' as const),
    actions:
      schema.type === 'collection'
        ? schemaActions(schema, 'entry')
        : schemaActions(schema),
    media: configuredMediaSchemas(configuration),
  }
}

/** The document's fields as the editor edits them. */
function readContent(
  schema: ContentSchema,
  media: Media,
  parsed: unknown,
): {
  mode: 'structured' | 'structured-list'
  content: JsonObject | JsonValue[]
} {
  const fields = schemaFields(schema)
  const value = toJsonValue(parsed)
  if (contentI18n(schema)?.scheme === 'fields') {
    const content = transformLocalizedDocument(
      schema,
      value as JsonObject,
      (nested, data) =>
        transformContentFields(
          nested,
          transformMediaFieldValues(nested, data, media, 'read'),
          'read',
          { initializeMissing: false },
        ),
    )
    return {
      mode: schema.list && !schema.localized ? 'structured-list' : 'structured',
      content,
    }
  }
  if (schema.list) {
    if (!Array.isArray(value))
      throw new Error('Expected a list at the root of this content file')
    return {
      mode: 'structured-list',
      content: transformContentFields(
        fields,
        transformMediaFieldValues(fields, value, media, 'read'),
        'read',
      ),
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected a JSON object')
  return {
    mode: 'structured',
    content: transformContentFields(
      fields,
      transformMediaFieldValues(fields, value, media, 'read'),
      'read',
    ),
  }
}

/** The fields of a file that does not exist yet. */
function blankContent(schema: ContentSchema): JsonObject | JsonValue[] {
  const fields = schemaFields(schema)
  if (
    contentI18n(schema)?.scheme === 'fields' &&
    (!schema.list || schema.localized)
  )
    return schema.localized ? {} : initializeStructuredContent(fields)
  return schema.list ? [] : initializeStructuredContent(fields)
}

/**
 * The editor's data for `path`. `source` is the mirror's text, `undefined` when the file does not
 * exist yet (a translation, or a fixed file the collection may create).
 */
export function entryData(
  configuration: Record<string, unknown>,
  schema: ContentSchema,
  path: string,
  source: string | undefined,
  sha: string | null,
) {
  const shared = {
    ...metadata(configuration, schema, path),
    source: source ?? '',
    sha,
    path,
  }
  if (!structured(schema)) return { ...shared, mode: 'raw' as const }
  const read =
    source === undefined
      ? {
          mode: (schema.list &&
          !(contentI18n(schema)?.scheme === 'fields' && schema.localized)
            ? 'structured-list'
            : 'structured') as 'structured' | 'structured-list',
          content: blankContent(schema),
        }
      : readContent(
          schema,
          shared.media,
          parseContent(source, serialization(schema)),
        )
  return {
    ...shared,
    ...read,
    fields: schemaFields(schema) as JsonValue,
    ...(schema.list ? { list: schema.list as JsonValue } : {}),
  }
}

export type EntryData = ReturnType<typeof entryData>
export type StructuredEntryData = Exclude<EntryData, { mode: 'raw' }>

/** The text a save commits for `content`, on top of the mirror's `original` text. */
export function serializeEntry(
  configuration: Record<string, unknown>,
  schema: ContentSchema,
  content: JsonValue,
  original: string | undefined,
): string {
  const media = configuredMediaSchemas(configuration)
  const options = serialization(schema)
  const fields = schemaFields(schema)
  const document = Array.isArray(content) ? content : toJsonObject(content)
  const parsedOriginal = () =>
    toJsonValue(parseContent(original ?? '', options))
  if (contentI18n(schema)?.scheme === 'fields') {
    const persisted = transformLocalizedDocument(
      schema,
      document,
      (nested, data) =>
        transformContentFields(
          nested,
          transformMediaFieldValues(nested, data, media, 'write'),
          'write',
        ),
    )
    return serializeContent(
      original === undefined
        ? persisted
        : (preserveUnmanagedDocument(
            schema,
            parsedOriginal(),
            persisted,
          ) as typeof persisted),
      { ...options, originalSource: original },
    )
  }
  const managed = projectContentFields(fields, document)
  const settings = toJsonObject(configuration.settings ?? {})
  const merge =
    toJsonObject(settings.content ?? {}).merge === true &&
    original !== undefined &&
    !Array.isArray(managed)
  const sanitized = sanitizeStructuredContent(managed)
  const persisted = transformContentFields(
    fields,
    transformMediaFieldValues(
      fields,
      merge
        ? managed
        : Array.isArray(document)
          ? Array.isArray(sanitized)
            ? sanitized
            : []
          : toJsonObject(sanitized),
      media,
      'write',
    ),
    'write',
  )
  return serializeContent(
    merge
      ? (preserveUnmanagedDocument(
          schema,
          parsedOriginal(),
          persisted,
        ) as typeof persisted)
      : persisted,
    { ...options, originalSource: original },
  )
}

/** How a raw editor's text is stored as a draft: as it is. */
export const rawEntryCodec = {
  schema: 'raw',
  encode: (value: string) => value,
  decode: (text: string) => text,
}

/** How a structured editor's value of `entry` is stored as a draft: the file text a save commits. */
export function structuredEntryCodec(
  configuration: Record<string, unknown>,
  schema: ContentSchema,
  entry: StructuredEntryData,
) {
  const original = entry.sha === null ? undefined : entry.source
  return {
    schema: JSON.stringify([
      entry.mode,
      entry.fields,
      entry.i18n,
      entry.localized,
    ]),
    encode: (value: JsonObject | JsonValue[]) =>
      serializeEntry(configuration, schema, value, original),
    decode: (text: string) =>
      readContent(
        schema,
        entry.media,
        parseContent(text, serialization(schema)),
      ).content,
  }
}

/**
 * Where a new entry of `schema` goes (as upstream's create did): the typed `filename`, or the
 * collection's template filled from `content` in `locale`, under `parent` and localized. A
 * `copy` names a copy for a path already taken: `-copy` ends the file's stem, or a bundle's
 * folder when the template's last part is a fixed index file, before the locale is applied
 * (`hello-1.fr.md`).
 */
export function creationPath(
  schema: ContentSchema,
  parent: string,
  locale: string,
  input: { filename: string } | { content: JsonValue },
  copy?: string,
) {
  let filename: string
  let template = ''
  if ('filename' in input) {
    filename = input.filename.trim()
    if (filenamePathIssue(filename, false))
      throw new Error('Enter a valid filename without a folder path')
  } else {
    if (typeof schema.filename !== 'string')
      throw new Error('Collection filename template is missing')
    template = schema.filename
    const i18n = contentI18n(schema)
    const content = input.content
    filename = generateContentFilename(
      template,
      schema,
      Array.isArray(content) || !content || typeof content !== 'object'
        ? {}
        : i18n?.scheme === 'fields'
          ? toJsonObject(projectLocale(schema, content, locale || i18n.default))
          : content,
    )
  }
  if (copy !== undefined) filename = numberedFilename(filename, template, copy)
  const directory = template.startsWith('/')
    ? collectionDirectoryPath(schema)
    : parent
  const path = normalizeGitPath(
    localizedPath(
      schema,
      directory ? `${directory}/${filename}` : filename,
      locale || (contentI18n(schema)?.default ?? ''),
    ),
  )
  if (
    typeof schema.extension === 'string' &&
    getFileExtension(path) !== schema.extension
  )
    throw new Error('Entry extension does not match its content schema')
  return path
}

/**
 * Where a create writes and where the Repo puts a copy's number when that path is taken: the
 * UTF-8 byte offset the `-n` goes at, as upstream numbered a taken name.
 */
export function creationTarget(
  schema: ContentSchema,
  parent: string,
  locale: string,
  input: { filename: string } | { content: JsonValue },
) {
  const path = creationPath(schema, parent, locale, input)
  const marked = creationPath(schema, parent, locale, input, '0')
  let at = 0
  while (at < path.length && path[at] === marked[at]) at++
  return { path, number_at: new TextEncoder().encode(path.slice(0, at)).length }
}

function numberedFilename(filename: string, template: string, copy: string) {
  const parts = filename.split('/')
  const templateParts = filenameTemplatePath(template).split('/')
  const last = parts.length - 1
  const bundle = templateParts
    .map((part) => /\{(?:primary|slug|fields\.[^}]+)\}/.test(part))
    .lastIndexOf(true)
  const index =
    bundle >= 0 && !templateParts[last]?.includes('{') ? bundle : last
  const segment = parts[index]
  const dot = index === last ? segment.lastIndexOf('.') : -1
  parts[index] =
    dot > 0
      ? `${segment.slice(0, dot)}-${copy}${segment.slice(dot)}`
      : `${segment}-${copy}`
  return parts.join('/')
}
