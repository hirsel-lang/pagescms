import { describe, expect, it } from 'vitest'

import { allowedMediaEntries, parentMediaPath } from './media-model'

const entries = [
  {
    id: 'z',
    type: 'file' as const,
    name: 'z.jpg',
    path: 'media/z.jpg',
    sha: 'z',
    size: 10,
    contentType: 'image/jpeg',
  },
  {
    id: 'directory:media/Archive',
    type: 'dir' as const,
    name: 'Archive',
    path: 'media/Archive',
    sha: null,
    size: null,
    contentType: null,
  },
  {
    id: 'a',
    type: 'file' as const,
    name: 'a.pdf',
    path: 'media/a.pdf',
    sha: 'a',
    size: 30,
    contentType: null,
  },
  {
    id: 'b',
    type: 'file' as const,
    name: 'b.jpg',
    path: 'media/b.jpg',
    sha: 'b',
    size: 20,
    contentType: 'image/jpeg',
  },
]

it('keeps folders and the allowed extensions', () => {
  expect(
    allowedMediaEntries(entries, ['JPG']).map((entry) => entry.name),
  ).toEqual(['z.jpg', 'Archive', 'b.jpg'])
})

describe('parentMediaPath', () => {
  it('does not navigate above the configured root', () => {
    expect(parentMediaPath('media/photos', 'media')).toBe('media')
    expect(parentMediaPath('media', 'media')).toBe('media')
  })
})

it('an empty allowed set hides files while leaving directories navigable', () => {
  expect(allowedMediaEntries(entries, [])).toEqual(
    entries.filter((entry) => entry.type === 'dir'),
  )
})
it('navigates one level up in repository-root media', () => {
  expect(parentMediaPath('images/nested', '')).toBe('images')
  expect(parentMediaPath('images', '')).toBe('')
})
