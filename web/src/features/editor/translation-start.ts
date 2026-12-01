// A translation started from another language opens with that language's content as its first
// draft. The seed is held in memory for the navigation only, keyed by account and destination.
import type { JsonObject, JsonValue } from '#/shared/json'

export type TranslationValue = JsonObject | JsonValue[] | string

const staged = new Map<string, TranslationValue>()

export function translationStartKey(
  account: string,
  destination: { repoId: string; branch: string; name: string; path: string },
) {
  return JSON.stringify([
    account,
    destination.repoId,
    destination.branch,
    destination.name,
    destination.path,
  ])
}

/** Replaces the seed at `key`; no `value` leaves the destination blank. */
export function stageTranslation(key: string, value?: TranslationValue) {
  staged.delete(key)
  if (value !== undefined) staged.set(key, structuredClone(value))
}

/** The seed at `key`, removed. */
export function takeStagedTranslation(key: string) {
  const value = staged.get(key)
  staged.delete(key)
  return value
}
