// The options of a reference field (docs/DESIGN.md §5.3): pages of the Repo's `references` view
// of the referenced collection, searched by the view, and the entries the field's stored values
// name from its `references_lookup` view, with each row's value and label filled from the
// field's templates in the browser as upstream's server did.
import { useEffect, useMemo, useState } from 'react'
import { refusalMessage, useRepoView } from '#/place'
import type { Frozen, ReferenceOption } from '#/place'
import { useRepository } from '#/features/repository/repository-context'
import { rowFields } from '#/features/collections/collection-data'
import { findContentSchema } from '#/shared/configuration-content'
import { getContentPrimaryField } from '#/lib/content-filename'
import type { ComboboxOption } from '#/components/option-combobox'

export interface ReferenceQueryInput {
  locale?: string
  branch: string
  collection: string
  valueTemplate: string
  labelTemplate: string
  searchFields: string[]
}

function access(value: unknown, path: string): unknown {
  let cursor = value
  for (const segment of path.split('.')) {
    if (
      segment === '__proto__' ||
      segment === 'constructor' ||
      segment === 'prototype' ||
      !cursor ||
      typeof cursor !== 'object' ||
      !Object.hasOwn(cursor, segment)
    )
      return
    cursor = (cursor as Record<string, unknown>)[segment]
  }
  return cursor
}

/** `template` with `{name}`, `{path}`, `{primary}`, `{locale}` and `{fields.x}` filled in. */
export function referenceText(
  template: string,
  item: Record<string, unknown>,
  fields: Record<string, unknown>,
) {
  return template.replace(
    /\\([{}])|\{([^}]+)\}/g,
    (_match, escaped: string | undefined, token: string) => {
      if (escaped) return escaped
      const value = ['name', 'path', 'primary', 'locale'].includes(token)
        ? item[token]
        : access(fields, token.replace(/^fields\./, ''))
      return value === undefined || value === null ? '' : String(value)
    },
  )
}

function option(
  input: ReferenceQueryInput,
  primary: string | undefined,
  reference: Frozen<ReferenceOption>,
): ComboboxOption | undefined {
  const fields = rowFields(reference.row)
  const item = {
    locale: input.locale,
    name: reference.path.slice(reference.path.lastIndexOf('/') + 1),
    path: reference.path,
    primary: primary ? access(fields, primary) : undefined,
  }
  const value = referenceText(input.valueTemplate, item, fields)
  return value
    ? { value, label: referenceText(input.labelTemplate, item, fields) }
    : undefined
}

/** How many stored values one `references_lookup` resolves. */
const LOOKUP_MAX = 25

/**
 * What the value template stores of an entry, as `references_lookup` names it: `name`, `path`
 * or a listed field. `None` when the template is not one token, so a value names no one field.
 */
export function storedField(template: string, primary: string | undefined) {
  const token = /^\{([^{}]+)\}$/.exec(template.trim())?.[1]
  if (!token || token === 'locale') return undefined
  if (token === 'primary') return primary
  return token.replace(/^fields\./, '')
}

export function useReferenceOptions(
  input: ReferenceQueryInput & { selectedValues: string[] },
) {
  const { configuration } = useRepository()
  const schema = configuration
    ? findContentSchema(configuration, input.collection)
    : undefined
  const primary = schema ? getContentPrimaryField(schema) : undefined
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 200)
    return () => window.clearTimeout(timer)
  }, [search])
  const [page, setPage] = useState(0)
  const [loaded, setLoaded] = useState<{
    query: string
    pages: ComboboxOption[][]
  }>({ query: '', pages: [] })
  useEffect(() => setPage(0), [query, input.collection])
  const view = useRepoView('references', {
    branch: input.branch,
    collection: input.collection,
    search: query,
    page,
  })
  const field = storedField(input.valueTemplate, primary)
  const values = field
    ? [...new Set(input.selectedValues)].sort().slice(0, LOOKUP_MAX)
    : []
  const selected = useRepoView('references_lookup', {
    branch: input.branch,
    collection: input.collection,
    field: field ?? 'path',
    values,
  })
  const selectedOptions = useMemo(
    () =>
      selected.status === 'ready'
        ? selected.value.items.flatMap((item) => {
            const found = option(input, primary, item)
            return found ? [found] : []
          })
        : [],
    [selected],
  )
  const items = view.status === 'ready' ? view.value : undefined
  useEffect(() => {
    if (!items) return
    const options = items.items.flatMap((item) => {
      const found = option(input, primary, item)
      return found ? [found] : []
    })
    setLoaded((current) => {
      const pages = current.query === query ? [...current.pages] : []
      pages[page] = options
      return { query, pages }
    })
  }, [items])
  const options = useMemo(() => {
    const values = new Map<string, ComboboxOption>()
    for (const options of loaded.pages)
      for (const item of options ?? []) values.set(item.value, item)
    for (const item of selectedOptions) values.set(item.value, item)
    return [...values.values()]
  }, [loaded, selectedOptions])
  const count = loaded.pages.reduce((total, p) => total + (p?.length ?? 0), 0)
  const more =
    items !== undefined &&
    loaded.query === query &&
    loaded.pages.length === page + 1 &&
    BigInt(count) < items.total &&
    items.items.length > 0
  return {
    options,
    loading: view.status === 'pending' || search !== query,
    error:
      view.status === 'refused'
        ? new Error(refusalMessage(view.refusal))
        : selected.status === 'refused'
          ? new Error(refusalMessage(selected.refusal))
          : null,
    retry: () => {},
    onSearch: setSearch,
    onLoadMore: more ? () => setPage(page + 1) : undefined,
  }
}
