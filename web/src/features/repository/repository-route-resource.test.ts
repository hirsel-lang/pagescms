import { expect, it } from 'vitest'
import { hasRepositoryResource } from './repository-route-resource'

it('distinguishes absent and wrong-kind resources', () => {
  const configuration = {
    content: [{ name: 'posts', type: 'collection', path: 'posts' }],
    media: [{ name: 'images', input: 'images', output: '/images' }],
  }
  expect(hasRepositoryResource(configuration, 'posts', 'collection')).toBe(true)
  expect(hasRepositoryResource(configuration, 'images', 'media')).toBe(true)
  for (const [name, type] of [
    ['missing', 'collection'],
    ['posts', 'file'],
    ['missing', 'media'],
  ] as const)
    expect(hasRepositoryResource(configuration, name, type)).toBe(false)
  expect(hasRepositoryResource(null, 'posts', 'collection')).toBe(false)
})
