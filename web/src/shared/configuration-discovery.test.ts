import { describe, expect, it } from 'vitest'

import { getConfigurationActionNames } from '#/shared/configuration-discovery'

describe('getConfigurationActionNames', () => {
  it('collects top-level, collection and media actions once each', () => {
    const configuration = {
      content: [
        {
          type: 'collection',
          name: 'posts',
          actions: [
            { name: 'publish', label: 'Publish', workflow: 'publish.yml' },
            { name: 'preview', label: 'Preview', workflow: 'preview.yml' },
          ],
        },
        { type: 'collection', name: 'drafts' },
        { type: 'file', name: 'settings' },
      ],
      media: [{ name: 'default' }, { name: 'private' }],
      actions: [
        { name: 'publish', label: 'Publish', workflow: 'publish.yml' },
        { name: 'preview', label: 'Preview', workflow: 'preview.yml' },
      ],
      navigation: {
        content: [
          {
            type: 'group',
            name: 'writing',
            items: [
              { type: 'collection', name: 'posts' },
              { type: 'collection', name: 'drafts' },
            ],
          },
        ],
        media: [
          { type: 'media', name: 'default' },
          { type: 'media', name: 'private' },
        ],
      },
    }

    expect(getConfigurationActionNames(configuration)).toEqual([
      'publish',
      'preview',
    ])
  })
})
