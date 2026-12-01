import { describe, expect, it } from 'vitest'

import { parentMediaPath } from './media-model'

describe('parentMediaPath', () => {
  it('does not navigate above the configured root', () => {
    expect(parentMediaPath('media/photos', 'media')).toBe('media')
    expect(parentMediaPath('media', 'media')).toBe('media')
  })
})

it('navigates one level up in repository-root media', () => {
  expect(parentMediaPath('images/nested', '')).toBe('images')
  expect(parentMediaPath('images', '')).toBe('')
})
