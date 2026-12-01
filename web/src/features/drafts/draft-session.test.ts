import { describe, expect, it, vi } from 'vitest'
import { FILE_MAX, PART_MAX, type DraftView, type Patch } from '#/place'
import { DraftSession, type DraftTransport } from './draft-session'
import { joinParts, textPatches, WHOLE_MAX } from './draft-text'

// A model of one `drafts` row as docs/DESIGN.md §5.5 states it, written apart from the session:
// a put at the stored revision replaces `Local` and raises the revision; any other revision is
// refused `Stale(rev)`; a `Part` run is applied by its last part.
class RepoModel {
  rev = 0n
  local = ''
  base = 'mirror'
  private staged: Uint8Array[] = []
  put(expected: bigint, patch: Patch) {
    if (expected !== this.rev)
      return {
        ok: false as const,
        refusal: { tag: 'Stale' as const, value: this.rev },
      }
    if (patch.tag === 'Whole') {
      this.local = new TextDecoder().decode(patch.value)
    } else {
      const [n, of, bytes] = patch.values
      this.staged[n] = bytes
      if (n + 1 < of) return { ok: true as const, value: this.rev }
      this.local = joinParts(this.staged)
      this.staged = []
    }
    this.rev += 1n
    return { ok: true as const, value: this.rev }
  }
  view(): DraftView {
    const bytes = (text: string) => [new TextEncoder().encode(text)]
    return {
      row: {
        base_sha: { tag: 'Some', value: { hex: 'a1' } },
        rev: this.rev,
        state: { tag: 'Editing' },
        updated_ms: 1n,
        size: BigInt(this.local.length),
        base_parts: 1,
        local_parts: 1,
        latest_parts: 0,
      },
      base: bytes(this.base),
      local: bytes(this.local),
      latest: [],
    }
  }
  transport(): DraftTransport {
    return {
      put: async (expected, patch) => this.put(expected, patch),
      discard: async () => {
        this.rev = 0n
        return { ok: true, value: undefined }
      },
      save: async () => ({ ok: true, value: { n: 1n } }),
      resolve: async () => ({ ok: true, value: { n: 2n } }),
    }
  }
}

const text = {
  encode: (value: string) => value,
  decode: (value: string) => value,
}
const mirror = { value: 'mirror', sha: 'a1' }

function tab(repo: RepoModel) {
  const session = new DraftSession('k', text, repo.transport(), 'mirror', 'a1')
  session.receive(undefined, mirror)
  return session
}

describe('a draft shared by two tabs (§5.5 "rev differs")', () => {
  it('re-applies typing over a revision written elsewhere instead of dropping either side', async () => {
    vi.useFakeTimers()
    const repo = new RepoModel()
    const a = tab(repo)
    const b = tab(repo)
    a.setValue('from A')
    await a.flush()
    expect(repo.local).toBe('from A')
    // B types before it has seen A's revision; its put is Stale and must re-apply, not fail.
    b.setValue('from B')
    await b.flush()
    expect(repo.local).toBe('from B')
    expect(b.getSnapshot().error).toBeNull()
    // A has not typed since, so B's revision replaces A's text when the view delivers it.
    a.receive(repo.view(), mirror)
    expect(a.getSnapshot().value).toBe('from B')
    // A view arriving while A has unsent typing must not overwrite it.
    a.setValue('A again')
    b.setValue('B again')
    await b.flush()
    a.receive(repo.view(), mirror)
    expect(a.getSnapshot().value).toBe('A again')
    await a.flush()
    expect(repo.local).toBe('A again')
    vi.useRealTimers()
  })

  it('removes the draft when the text returns to the branch text', async () => {
    const repo = new RepoModel()
    const a = tab(repo)
    a.setValue('changed')
    await a.flush()
    a.setValue('mirror')
    await a.flush()
    expect(repo.rev).toBe(0n)
    expect(a.getSnapshot().dirty).toBe(false)
  })
})

describe('draft.put patches (iface Patch, kernel part rules)', () => {
  it('splits by bytes into full parts and rejoins to the same text', () => {
    // Multi-byte characters put part boundaries inside a character; a split by UTF-16 units
    // would give parts of the wrong size.
    const big = 'é'.repeat(WHOLE_MAX)
    const patches = textPatches(big)
    const parts = patches.map((patch) => {
      expect(patch.tag).toBe('Part')
      return patch.tag === 'Part' ? patch.values : undefined
    })
    parts.forEach((part, n) => {
      expect(part![0]).toBe(n)
      expect(part![1]).toBe(parts.length)
      if (n + 1 < parts.length) expect(part![2].length).toBe(Number(PART_MAX))
    })
    expect(joinParts(parts.map((part) => part![2]))).toBe(big)
    expect(() => textPatches('x'.repeat(Number(FILE_MAX) + 1))).toThrow()
  })
})
