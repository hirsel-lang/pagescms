// `.pages.yml` as the Repo's typed `iface.Config`, for `ConfigPut`. The Repo kernel's own
// parser is not there yet, so the harness answers `ParseConfig` the way the Directory will:
// the SPA's parser and normalizer (web/src/shared) read the text, and this maps the result
// onto the wire shape with the defaults the SPA applies. Only what the kernel reads matters:
// content paths, formats and locales, listing fields, media roots, actions and navigation.
import { normalizeConfiguration } from '../../web/src/shared/configuration.ts'
import { parseConfigurationSource } from '../../web/src/shared/configuration-source.ts'

type Rec = Record<string, unknown>
type Opt<T> = { tag: 'None' } | { tag: 'Some'; value: T }

const none = { tag: 'None' } as const
const some = <T>(value: T): Opt<T> => ({ tag: 'Some', value })
const tag = (name: string) => ({ tag: name })

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const optStr = (v: unknown): Opt<string> => (typeof v === 'string' ? some(v) : none)
const optBool = (v: unknown): Opt<boolean> => (typeof v === 'boolean' ? some(v) : none)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const strings = (v: unknown): string[] =>
  list(v).filter((x): x is string => typeof x === 'string')

/** `operations: false` turns all three off; an absent key is allowed. */
function operations(v: unknown) {
  const allowed = (key: string) => v !== false && !(isRec(v) && v[key] === false)
  return { create: allowed('create'), rename: allowed('rename'), delete: allowed('delete') }
}

const FORMATS: Record<string, string> = {
  'yaml-frontmatter': 'YamlFrontmatter',
  'json-frontmatter': 'JsonFrontmatter',
  'toml-frontmatter': 'TomlFrontmatter',
  yaml: 'Yaml',
  json: 'Json',
  toml: 'Toml',
  datagrid: 'Datagrid',
  code: 'Code',
  raw: 'Raw',
}

const FIELDS: Record<string, string> = {
  boolean: 'Boolean',
  code: 'Code',
  date: 'Date',
  file: 'File',
  image: 'Image',
  number: 'Number',
  'rich-text': 'RichText',
  select: 'Select',
  string: 'Str',
  text: 'Text',
  uuid: 'Uuid',
  object: 'Object',
  block: 'Block',
}

function formatOf(entry: Rec): { format: string; extension: string } {
  const path = str(entry.path) ?? ''
  const extension =
    str(entry.extension) ??
    (entry.type === 'file' ? (path.split('.').pop() ?? 'md') : 'md')
  const named = str(entry.format)
  if (named && FORMATS[named]) return { format: FORMATS[named], extension }
  const byExtension: Record<string, string> = {
    json: 'Json',
    yaml: 'Yaml',
    yml: 'Yaml',
    toml: 'Toml',
  }
  return {
    format: byExtension[extension] ?? (entry.fields ? 'YamlFrontmatter' : 'Raw'),
    extension,
  }
}

function fieldOf(field: Rec): unknown {
  const type = str(field.type) ?? 'string'
  const kind =
    type === 'reference'
      ? { tag: 'Reference', value: str(isRec(field.options) ? field.options.collection : '') ?? '' }
      : FIELDS[type]
        ? tag(FIELDS[type])
        : { tag: 'Custom', value: type }
  return {
    name: str(field.name) ?? '',
    kind,
    list: field.list === true || isRec(field.list),
    required: field.required === true,
    localized: field.i18n === true,
    fields: list(field.fields).filter(isRec).map(fieldOf),
    blocks: list(field.blocks).filter(isRec).map(fieldOf),
    block_key: optStr(field.blockKey),
  }
}

function commitOf(value: unknown): unknown {
  const commit = isRec(value) ? value : {}
  const templates = isRec(commit.templates) ? commit.templates : {}
  const identity = str(commit.identity)
  return {
    templates: {
      create: optStr(templates.create),
      update: optStr(templates.update),
      delete: optStr(templates.delete),
      rename: optStr(templates.rename),
    },
    allow_custom_message: optBool(commit.allowCustomMessage ?? commit.allow_custom_message),
    identity: identity === 'app' ? some(tag('App')) : identity === 'user' ? some(tag('User')) : none,
  }
}

function actionOf(action: Rec): unknown {
  const confirm = action.confirm
  const scope = str(action.scope)
  return {
    name: str(action.name) ?? '',
    label: str(action.label) ?? str(action.name) ?? '',
    workflow: str(action.workflow) ?? '',
    ref_name: optStr(action.ref),
    cancelable: action.cancelable === true,
    scope: scope ? some(tag(scope[0].toUpperCase() + scope.slice(1))) : none,
    confirm: isRec(confirm)
      ? {
          tag: 'Custom',
          value: {
            title: optStr(confirm.title),
            message: optStr(confirm.message),
            button: optStr(confirm.button),
          },
        }
      : confirm === false
        ? tag('Off')
        : tag('On'),
    fields: list(action.fields)
      .filter(isRec)
      .map((field) => {
        const input = str(field.type) ?? 'text'
        const value = field.default
        return {
          name: str(field.name) ?? '',
          label: str(field.label) ?? str(field.name) ?? '',
          input: tag(input[0].toUpperCase() + input.slice(1)),
          required: field.required === true,
          default:
            typeof value === 'string'
              ? some({ tag: 'Str', value })
              : typeof value === 'number'
                ? some({ tag: 'Num', value })
                : typeof value === 'boolean'
                  ? some({ tag: 'Flag', value })
                  : none,
          options: list(field.options).map((option) =>
            isRec(option)
              ? { label: String(option.label ?? option.value), value: String(option.value) }
              : { label: String(option), value: String(option) },
          ),
        }
      }),
  }
}

/** The normalizer's resolved locales: `{code, label?}` records. */
const localesOf = (v: unknown) =>
  list(v)
    .filter(isRec)
    .map((locale) => ({ code: str(locale.code) ?? '', label: optStr(locale.label) }))

function i18nOf(value: unknown): Opt<unknown> {
  if (!isRec(value)) return none
  return some({ default: optStr(value.default), locales: localesOf(value.locales) })
}

/** A content item's `i18n` once the normalizer applied the repository's locales to it. */
function contentI18nOf(value: unknown): Opt<unknown> {
  if (!isRec(value)) return none
  const path = isRec(value.path) ? value.path : undefined
  const fallback = (v: unknown) =>
    v === 'omit' ? some(tag('Omit')) : v === 'explicit' ? some(tag('Explicit')) : none
  const capital = (v: unknown) => String(v).charAt(0).toUpperCase() + String(v).slice(1)
  return some({
    scheme: tag(value.scheme === 'fields' ? 'Fields' : 'Files'),
    default: optStr(value.default),
    locales: localesOf(value.locales),
    path: !path
      ? none
      : path.type === 'folder'
        ? some({
            tag: 'Folder',
            value: {
              position: tag(capital(path.position)),
              after: optStr(path.after),
              default: fallback(path.default),
            },
          })
        : some({
            tag: 'Filename',
            value: {
              position: tag(capital(path.position)),
              separator: optStr(path.separator),
              default: fallback(path.default),
            },
          }),
  })
}

function contentOf(entry: Rec): unknown {
  const { format, extension } = formatOf(entry)
  const view = isRec(entry.view) ? entry.view : {}
  const defaults = isRec(view.default) ? view.default : {}
  const order = str(defaults.order)
  const layout = str(view.layout)
  return {
    name: str(entry.name) ?? '',
    label: str(entry.label) ?? str(entry.name) ?? '',
    icon: optStr(entry.icon),
    kind: tag(entry.type === 'file' ? 'File' : 'Collection'),
    path: str(entry.path) ?? '',
    format: tag(format),
    extension,
    delimiters: none,
    filename: optStr(typeof entry.filename === 'string' ? entry.filename : undefined),
    filename_field: none,
    subfolders: entry.subfolders !== false,
    exclude: strings(entry.exclude),
    large: false,
    operations: operations(entry.operations),
    listing: {
      layout: layout === 'tree' ? some(tag('Tree')) : layout === 'list' ? some(tag('Flat')) : none,
      folders_first: none,
      node: none,
      fields: strings(view.fields),
      primary: optStr(view.primary),
      sort: strings(view.sort),
      search: strings(view.search),
      default_search: optStr(defaults.search),
      default_sort: optStr(defaults.sort),
      default_order: order === 'desc' ? some(tag('Desc')) : order === 'asc' ? some(tag('Asc')) : none,
    },
    fields: list(entry.fields).filter(isRec).map(fieldOf),
    list: entry.list === true,
    i18n: contentI18nOf(entry.i18n),
    commit: commitOf(entry.commit),
    actions: list(entry.actions).filter(isRec).map(actionOf),
  }
}

function mediaOf(media: Rec): unknown {
  const extensions = media.extensions
  return {
    name: str(media.name) ?? 'default',
    label: str(media.label) ?? str(media.name) ?? 'Media',
    icon: optStr(media.icon),
    input: str(media.input) ?? '',
    output: str(media.output) ?? '/',
    path: none,
    extensions: Array.isArray(extensions) ? some(strings(extensions)) : none,
    rename: tag(
      media.rename === 'random'
        ? 'Random'
        : media.rename === true || media.rename === 'safe'
          ? 'Safe'
          : 'Keep',
    ),
    commit: commitOf(media.commit),
    actions: list(media.actions).filter(isRec).map(actionOf),
  }
}

function navigationOf(content: Rec[], media: Rec[]): unknown {
  const item = (kind: string, value: Rec) => ({
    kind: tag(kind),
    name: str(value.name) ?? '',
    label: str(value.label) ?? str(value.name) ?? '',
    icon: optStr(value.icon),
    items: [],
  })
  return {
    content: content.map((entry) => item(entry.type === 'file' ? 'File' : 'Collection', entry)),
    media: media.map((value) => item('Media', value)),
  }
}

/** The typed configuration of `text`, or the errors that keep it from being one. */
export function configOf(text: string): {
  config: Opt<unknown>
  errors: { path: string; message: string }[]
} {
  const parsed = parseConfigurationSource(text)
  const errors = parsed.diagnostics
    .filter(({ code }) => !['UNRESOLVED_ALIAS', 'CYCLIC_ALIAS', 'DUPLICATE_KEY'].includes(code))
    .map((d) => ({ path: '', message: String(d.message) }))
  if (errors.length) return { config: none, errors }
  let normalized: Rec
  try {
    normalized = normalizeConfiguration(parsed.configuration) as Rec
  } catch (cause) {
    return {
      config: none,
      errors: [{ path: '', message: cause instanceof Error ? cause.message : String(cause) }],
    }
  }
  const content = list(normalized.content).filter(isRec)
  const media = list(normalized.media).filter(isRec)
  const settings = isRec(normalized.settings) ? normalized.settings : {}
  const settingsContent = isRec(settings.content) ? settings.content : {}
  return {
    config: some({
      content: content.map(contentOf),
      media: media.map(mediaOf),
      actions: list(normalized.actions).filter(isRec).map(actionOf),
      settings: {
        config: settings.hide !== true,
        cache: settings.cache !== false,
        merge: optBool(settingsContent.merge),
        commit: commitOf(settings.commit),
      },
      i18n: i18nOf(normalized.i18n),
      navigation: navigationOf(content, media),
    }),
    errors: [],
  }
}
