// A draft's text on the wire (docs/DESIGN.md §2.5, §5.5): `draft_parts` rows of at most
// `PART_MAX` bytes come in through the views, and a `draft.put` sends one `Whole` or, above
// `WHOLE_MAX`, a run of `Part(n, of, bytes)` where every part but the last is exactly `PART_MAX`.
import { FILE_MAX, PART_MAX, type Patch } from '#/place'

/** The largest text sent as one `Whole` patch: one 128 KiB call (§2.10). */
export const WHOLE_MAX = 131072
const MAX_PARTS = 16

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

export function joinParts(parts: readonly Uint8Array[]): string {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const all = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return decoder.decode(all)
}

export class DraftTooLargeError extends Error {
  constructor() {
    super(
      `This draft is larger than ${Number(FILE_MAX) / 1024} KiB and cannot be stored.`,
    )
  }
}

/** The patches that carry `text`, in sending order. */
export function textPatches(text: string): Patch[] {
  const bytes = encoder.encode(text)
  if (bytes.length > Number(FILE_MAX)) throw new DraftTooLargeError()
  if (bytes.length <= WHOLE_MAX) return [{ tag: 'Whole', value: bytes }]
  const size = Number(PART_MAX)
  const of = Math.ceil(bytes.length / size)
  if (of > MAX_PARTS) throw new DraftTooLargeError()
  return Array.from({ length: of }, (_, n) => ({
    tag: 'Part' as const,
    values: [n, of, bytes.subarray(n * size, (n + 1) * size)] as [
      number,
      number,
      Uint8Array,
    ],
  }))
}

export function textBytes(text: string): Uint8Array {
  return encoder.encode(text)
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** A ULID: the id of an entry that has no path yet (`EntryId.New`). */
export function newDraftId(now = Date.now()): string {
  let time = ''
  for (let i = 0, t = now; i < 10; i++, t = Math.floor(t / 32))
    time = CROCKFORD[t % 32] + time
  const random = crypto.getRandomValues(new Uint8Array(16))
  let tail = ''
  for (const byte of random) tail += CROCKFORD[byte % 32]
  return time + tail
}
