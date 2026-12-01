// The value shapes of `hirsel sdk ts` bindings at HIRSEL-PIN (docs/DESIGN.md §5.2, §7.3 S4).
// Records are objects with the Hirsel field names, `u64`/`i64` are `bigint`, smaller integers
// are `number`, `Bytes` is `Uint8Array`, a union is `{tag}` / `{tag, value}` /
// `{tag, values: [...]}`.
import type { Access, Result } from '@hirsel/react'

export type { Access, Result }

export type Option<T> = { tag: 'None' } | { tag: 'Some'; value: T }

export type Frozen<T> = T extends Uint8Array
  ? Readonly<T>
  : T extends ReadonlyMap<infer K, infer V>
    ? ReadonlyMap<K, V>
    : T extends object
      ? { readonly [K in keyof T]: Frozen<T[K]> }
      : T

/** A call's outcome as the pin's client reports it. */
export type Outcome<R> =
  | { tag: 'Returned'; value: R }
  | { tag: 'Failed'; value: { tag: string } }
  | { tag: 'Refused'; value: { tag: string } }
  | { tag: 'Abandoned' | 'InDoubt' | 'LocallyUnknown' | 'RequestMismatch' }

/** The generated `PendingCall`: a promise of the outcome. */
export type PendingCall<T> = Promise<T> & { readonly intent: bigint }

export interface CallOptions {
  deadlineMs?: number
  signal?: AbortSignal
}

/** A `subscribeDecoded` subscription, as far as the adapter reads it. */
export interface DecodedSubscription<V> {
  value(): Access<Frozen<V>>
  current(): boolean
  unsubscribe(): void
}

/** What an optimistic recipe may change: the value of an open subscription (`signals.preview`). */
export interface Projection {
  value<V>(sub: DecodedSubscription<V>, value: V): void
}

export function some<T>(option: Option<T>): T | undefined {
  return option.tag === 'Some' ? option.value : undefined
}

/** `value` as an `Option`: `None` when it is undefined. */
export function maybe<T>(value: T | undefined): Option<T> {
  return value === undefined ? { tag: 'None' } : { tag: 'Some', value }
}
