// The seed of the fake GitHub: the `.pages.yml` every fixture repository carries and its
// starting files. Specs import `configuration` to build variants of it.
export const configuration = `
i18n:
  default: en
  locales: [en, fr, ar]
settings:
  cache: true
  content:
    merge: true
actions:
  - name: publish
    label: Publish
    workflow: deploy.yml
  - name: publish-preview
    label: Publish preview
    workflow: deploy.yml
    scope: sidebar
  - name: deploy
    label: Deploy site
    workflow: deploy.yml
    ref: current
    scope: overview
    confirm:
      title: Deploy site?
      message: This will trigger the deployment workflow.
      button: Deploy
media: public/images
content:
  - name: groups
    icon: not-a-real-icon
    label: Groups
    type: file
    path: content/groups.json
    actions:
      - name: confirmed-test
        label: Confirm workflow
        workflow: deploy.yml
        confirm:
          title: Deploy site?
          message: This will trigger the deployment workflow.
          button: Deploy
      - name: input-test
        label: Test action inputs
        workflow: deploy.yml
        confirm:
          title: Run input test?
          message: Check the supplied inputs.
          button: Start test
        fields:
          - name: title
            label: Action title
            type: text
            required: true
          - name: notes
            label: Action notes
            type: textarea
            required: true
          - name: environment
            label: Environment
            type: select
            required: true
            default: staging
            options:
              - label: Staging
                value: staging
              - label: Production
                value: production
          - name: force
            label: Force
            type: checkbox
            default: true
          - name: count
            label: Count
            type: number
            default: 2
      - name: input-no-confirm
        label: Inputs without confirmation
        workflow: deploy.yml
        confirm: false
        fields:
          - name: message
            label: Message
            type: text
            default: Hello
      - name: immediate-test
        label: Run immediately
        workflow: deploy.yml
        confirm: false
    fields:
      - name: authors
        label: Authors
        type: object
        readonly: true
        list:
          collapsible:
            collapsed: true
        fields:
          - name: name
            label: Full name
            type: string
            required: true
      - name: layout
        type: block
        required: true
        list:
          collapsible:
            collapsed: true
        blocks:
          - name: widget
            label: Widget
            fields:
              - name: heading
                label: Block heading
                type: string
              - name: body
                label: Body
                type: rich-text
  - name: posts
    icon: News01
    label: Posts
    type: collection
    path: content/posts
    filename: '{primary}.md'
    actions:
      - name: entry-test
        label: Test entry action
        workflow: entry-test.yml
        scope: entry
    fields:
      - name: title
        label: Title
        type: string
      - name: image
        label: Image
        type: image
      - name: body
        label: Body
        type: rich-text
        options:
          preserve: [hugo-shortcodes, { start: "[[%", end: "%]]" }, { start: "{{", end: "}}" }, { start: "{%", end: "%}" }]
          snippets:
            - label: Alert
              source: |
                <div class="alert"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg><h2>Heads up!</h2><section>You can add components and dependencies to your app.</section><footer><a href="/enable" class="btn" data-variant="outline">Enable</a></footer></div>
          html:
            keep: [figure, dl, div.callout, details, summary, span.badge, div.alert, div.alert section, div.alert footer]
            attributes: [data-variant]
            strip: [div.legacy]
            drop: [.discard]
  - name: html-editor
    label: HTML editor
    type: file
    path: content/html-editor.json
    fields:
      - name: body
        label: HTML body
        type: rich-text
        options:
          format: html
          preserve: [hugo-shortcodes, { start: "[[%", end: "%]]" }, { start: "{{", end: "}}" }, { start: "{%", end: "%}" }]
          snippets:
            - label: Alert
              source: |
                <div class="alert"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg><h2>Heads up!</h2><section>You can add components and dependencies to your app.</section><footer><a href="/enable" class="btn" data-variant="outline">Enable</a></footer></div>
          html:
            keep: [figure, dl, div.callout, details, summary, div.alert, div.alert section, div.alert footer]
            attributes: [data-variant]
            strip: [div.legacy]
            drop: [.discard]
  - name: code
    label: Code
    type: file
    path: content/code.json
    fields:
      - name: script
        label: Script
        type: code
        options:
          format: ts
      - name: locked
        label: Locked code
        type: code
        readonly: true
        options:
          format: json
  - name: raw-code
    label: Raw code
    type: file
    path: content/raw.ts
  - name: field-parity
    label: Field parity
    type: file
    path: content/field-parity.json
    fields:
      - name: status
        label: Status
        type: select
        options:
          placeholder: Choose status
          values:
            - name: draft
              label: Draft
            - name: published
              label: Published
      - name: date
        label: Date
        type: date
        options:
          format: dd/MM/yyyy
      - name: files
        label: Files
        type: file
        options:
          multiple: true
          rename: safe
  - name: selection-controls
    label: Selection controls
    type: file
    path: content/selection-controls.json
    fields:
      - name: status
        label: Selection status
        type: select
        required: true
        options:
          values: [Draft, Published]
      - name: topics
        label: Topics
        type: select
        options:
          multiple:
            min: 1
            max: 2
          values: [News, Guides, Reviews]
      - name: related
        label: Related post
        type: reference
        options:
          collection: posts
      - name: references
        label: Related posts
        type: reference
        options:
          collection: posts
          multiple: true
          max: 2
      - name: locked
        label: Locked topics
        type: select
        readonly: true
        options:
          multiple: true
          values: [News, Guides]
  - name: regression-controls
    label: Regression controls
    type: file
    path: content/regression-controls.json
    fields:
      - name: title
        label: Regression title
        type: string
      - name: numbers
        label: Numbers
        type: number
        list:
          min: 1
      - name: sections
        label: Sections
        type: object
        list:
          collapsible:
            collapsed: true
        fields:
          - name: title
            label: Section title
            type: string
            required: true
          - name: count
            label: Section count
            type: number
            required: true
      - name: summary
        label: Summary
        type: text
        options:
          minlength: 3
          maxlength: 30
      - name: brokenDate
        label: Broken date
        type: date
      - name: nestedTopics
        label: Nested topics
        type: select
        list: true
        options:
          multiple: true
          values: [News, Guides]
      - name: legacyReference
        label: Legacy reference
        type: reference
        options:
          collection: posts
          label: '{primary}'
      - name: files
        label: Repeated files
        type: file
        options:
          multiple: true
          unique: false
          rename: safe
  - name: merge-review
    label: Merge review
    type: file
    path: content/merge-review.json
    fields:
      - name: title
        label: Title
        type: string
      - name: published
        label: Published
        type: string
      - name: author
        label: Author
        type: object
        fields:
          - name: name
            label: Author name
            type: string
          - name: email
            label: Author email
            type: string
      - name: items
        label: Items
        type: object
        list: true
        fields:
          - name: title
            label: Item title
            type: string
  - name: translations
    label: Translations
    type: collection
    path: content/translations
    filename: '{primary}.json'
    fields:
      - {name: title, label: Title, type: string, localized: true, required: true}
      - {name: image, label: Image, type: image, localized: true}
      - {name: body, label: Body, type: rich-text, localized: true}
      - name: items
        type: object
        list: true
        fields:
          - {name: text, type: string, localized: true}
    i18n: {scheme: fields}
  - name: dictionary
    label: Translation dictionary
    type: file
    path: content/dictionary.json
    localized: true
    fields:
      - {name: title, label: Title, type: string}
      - {name: items, label: Items, type: string, list: true}
    i18n: {scheme: fields}
  - name: bundles
    type: collection
    path: hugo/pages
    filename: '{primary}/_index.md'
    view: {layout: tree, node: _index.md}
    i18n: {scheme: files, path: {type: filename, position: suffix}}
    fields: [{name: title, label: Title, type: string}]
  - name: dated-posts
    type: collection
    path: hugo/posts
    create: {label: Add a dated post}
    filename: '{year}/{month}/{primary}.md'
    i18n: {scheme: files, path: {type: filename, position: suffix}}
    fields: [{name: title, label: Title, type: string}]
  - name: archive-posts
    type: collection
    path: hugo/archive
    filename: '/{year}/{month}/{year}-{month}-{day}-{primary}.md'
    i18n: {scheme: files, path: {type: filename, position: suffix}}
    fields: [{name: title, label: Title, type: string}]
  - name: generic-pages
    type: collection
    path: content/generic
    filename: '{primary}.md'
    subfolders: false
    fields:
      - {name: title, type: string}
    i18n:
      scheme: files
      default: de
      locales: [de, en]
      path: {type: folder, position: parent}
  # Both multilingual collections share a two-group trail and a long label: the header
  # collapses such paths (repository-mobile-header.spec.ts).
  - name: multilingual
    label: Multilingual
    type: group
    items:
      - name: separate
        label: Separate translation files
        type: group
        items:
          - name: languages
            label: 'Prefix · default omitted for translated entries'
            type: collection
            path: content/languages
            filename: '{primary}.json'
            fields:
              - {name: title, label: Title, type: string, required: true}
              - {name: image, label: Image, type: image}
              - {name: body, label: Body, type: rich-text}
            i18n:
              scheme: files
              path: {type: filename, position: suffix, default: omit}
          - name: folder-languages
            extension: json
            label: 'Prefix · default omitted for translated entries'
            type: collection
            path: content/folder-languages
            fields:
              - {name: title, label: Title, type: string}
            i18n:
              scheme: files
              path: {type: folder, position: custom, after: content, default: omit}

`

/** The files every fixture repository starts with, by path. */
export const initialFiles: ReadonlyMap<string, string> = new Map(
  (
    [
  ['hugo/posts/news/.gitkeep', { content: '' }],
  ['hugo/archive/news/.gitkeep', { content: '' }],
  [
    'content/translations/hello.json',
    {
      content: JSON.stringify({
        title: { en: 'Hello', fr: 'Bonjour', ar: 'مرحبا' },
        image: { en: '/public/images/hero.svg' },
        body: {
          en: '![Example](/public/images/hero.svg)',
          fr: 'Bonjour **tout le monde**',
        },
        items: [
          { text: { en: 'One', fr: 'Un' } },
          { text: { en: 'Two', fr: 'Deux' } },
        ],
        unknown: { keep: true },
      }),
    },
  ],
  [
    'content/languages/hello.json',
    {
      content: JSON.stringify({
        title: 'Hello',
        image: '/public/images/hero.svg',
        body: '![Example](/public/images/hero.svg)',
      }),
    },
  ],
  [
    'content/languages/hello.fr.json',
    {
      content: JSON.stringify({
        title: 'Bonjour',
        image: '/public/images/hero.svg',
        body: 'Bonjour',
      }),
    },
  ],
  [
    'content/dictionary.json',
    {
      content: JSON.stringify({
        en: { title: 'Hello', items: ['One', 'Two'] },
        fr: { title: 'Bonjour', items: ['Un'] },
        unknown: { keep: true },
      }),
    },
  ],
  [
    'content/generic/de/about.md',
    { content: '---\ntitle: Über uns\n---\n' },
  ],
  [
    'content/generic/en/about.md',
    { content: '---\ntitle: About us\n---\n' },
  ],
  [
    'content/folder-languages/guides/about.json',
    { content: JSON.stringify({ title: 'About' }) },
  ],
  [
    'content/fr/folder-languages/guides/about.json',
    { content: JSON.stringify({ title: 'À propos' }) },
  ],
  [
    'content/merge-review.json',
    {
      content: JSON.stringify({
        title: 'Original title',
        published: 'Original date',
        author: { name: 'Original author', email: 'original@example.com' },
        items: [{ title: 'First item' }, { title: 'Second item' }],
      }),
    },
  ],
  [
    'content/html-editor.json',
    {
      content: JSON.stringify({
        body: '<div class="callout"><h2>HTML title</h2><p>Description</p></div>',
      }),
    },
  ],
  [
    'content/groups.json',
    {
      content: JSON.stringify({
        authors: [{ name: 'Ronan' }],
        layout: [{ _block: 'widget', heading: 'First block', body: 'Hello' }],
      }),
    },
  ],
  [
    'content/field-parity.json',
    {
      content: JSON.stringify({
        status: 'draft',
        date: '02/10/2026',
        files: ['public/images/parity-a.txt', 'public/images/parity-b.txt'],
      }),
    },
  ],
  [
    'content/regression-controls.json',
    {
      content: JSON.stringify({
        title: 'Regressions',
        numbers: [1, 2],
        sections: [{ title: '', count: null }],
        summary: 'Valid summary',
        brokenDate: 'invalid date',
        nestedTopics: [['News']],
        legacyReference: {
          value: 'content/posts/hello.md',
          label: 'Saved label',
        },
        files: ['public/images/parity-a.txt', 'public/images/parity-a.txt'],
      }),
    },
  ],
  ['public/images/parity-a.txt', { content: 'A' }],
  [
    'content/selection-controls.json',
    {
      content: JSON.stringify({
        status: 'Draft',
        topics: ['News'],
        related: 'content/posts/hello.md',
        references: ['content/posts/hello.md'],
        locked: ['Guides'],
      }),
    },
  ],
  ['public/images/parity-b.txt', { content: 'B' }],
  [
    'content/raw.ts',
    { content: 'const original: number = 42' },
  ],
  ['.pages.yml', { content: configuration }],
  [
    'content/posts/unchanged.md',
    {
      content:
        '---\ntitle: Unchanged rich text\n---\n![Hero](<public/images/hero.svg>)\n',
    },
  ],
  [
    'content/code.json',
    {
      content: JSON.stringify({
        script: 'const answer: number = 42',
        locked: '{"locked":true}',
      }),
    },
  ],
  [
    'content/posts/hello.md',
    {
      content: '---\ntitle: Hello world\n---\nWelcome to Pages CMS.\n',
    },
  ],
  [
    'public/images/hero.svg',
    {
      content:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="red"/></svg>',
    },
  ],
  [
    'public/images/cover.svg',
    {
      content:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="blue"/></svg>',
    },
  ],
  [
    'public/images/Library/nested.svg',
    {
      content:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="green"/></svg>',
    },
  ],
    // 205 files: more than two media pages of 100.
    ...Array.from({ length: 205 }, (_, index): [string, { content: string }] => [
      `public/images/pagination-test/image-${String(index + 1).padStart(3, '0')}.svg`,
      { content: `<svg xmlns="http://www.w3.org/2000/svg"><!-- ${index} --></svg>` },
    ]),
] as Array<[string, { content: string }]>
  ).map(([path, file]) => [path, file.content]),
)
