import { describe, expect, it } from 'vitest'
import { mediaCompletionAt } from './configuration-completion'

describe('configuration media property completion', () => {
  it('limits suggestions to the media object and direct list properties', () => {
    for (const source of [
      'media:\n  in',
      'media:\n  - name: images\n    st',
      'media:\n  - st',
    ]) {
      expect(mediaCompletionAt(source, source.length)).not.toBeNull()
    }
    for (const source of [
      'content:\n  st',
      'media:\n  commit:\n    st',
      'media:\n  input: images\ncontent:\n  st',
      'media:\n  input: im',
    ]) {
      expect(mediaCompletionAt(source, source.length)).toBeNull()
    }
  })
})
