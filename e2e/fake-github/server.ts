// A fake GitHub for the browser tests: one loopback HTTP server that answers both the
// `api.github.com` calls and the `github.com` token exchange. The Directory reaches it
// because its GitHub base URLs are configuration. Test-only; nothing here ships.
//
// State is kept per scope so tests do not see each other's writes. The scope is the
// UUID after the last `:` of the bearer token (`<token>:<scope>`), else the
// `x-pagescms-e2e-scope` header, else `default`. Parts of a token select canned
// accounts: `empty-accounts-token`, `empty-repositories-token`,
// `many-installations-token` (11 accounts), `multi-account-projects-token`,
// `searchable-repositories-token`, `slow-installations-token`.
//
// Like the fixture it replaces, a repository has one set of files shared by all of its
// branches, and all four fixture repositories share it.
//
// Run: `node e2e/fake-github/server.ts` (FAKE_GITHUB_PORT, FAKE_GITHUB_METRICS_PATH,
// FAKE_GITHUB_ASSET_ORIGIN), or call `startFakeGitHub` from a test setup.
import { createHash } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

import { initialFiles } from './seed.ts'

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface FakeGitHubOptions {
  port?: number
  /** Requests for GraphQL and media listings are appended to `<metricsPath>.<scope>`. */
  metricsPath?: string
  /** Origin that `download_url` values point at. */
  assetOrigin?: string
}

export interface FakeGitHub {
  url: string
  close: () => Promise<void>
}

interface Reply {
  status: number
  headers?: Record<string, string>
  body?: string | Buffer
}

type Files = Map<string, Buffer>

interface World {
  files: Files
  blobs: Map<string, Buffer>
  trees: Map<string, Files>
  commits: Map<string, Files>
  head: string
  createdBranches: Set<string>
  configuredBranches: Set<string>
  serial: number
  /** Each workflow dispatch, in order, as `GET /__fake/dispatches` lists them. */
  dispatches: Dispatch[]
}

export interface Dispatch {
  workflow: string
  ref: string
  inputs: Record<string, unknown>
}

const fixtureRepositories = [
  'fixture',
  'private-fixture',
  'performance-fixture',
  'private-performance-fixture',
]
const firstHead = '1111111111111111111111111111111111111111'

function sha1(...parts: Array<string | Buffer>) {
  const hash = createHash('sha1')
  for (const part of parts) hash.update(part)
  return hash.digest('hex')
}

/** The id git gives a blob with this content. */
function blobSha(content: Buffer) {
  return sha1(`blob ${content.length}\0`, content)
}

function directorySha(path: string) {
  return sha1(`fake-directory:${path}`)
}

function json(value: unknown, status = 200): Reply {
  return {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(value),
  }
}

function notFound(message = 'Not Found') {
  return json({ message }, 404)
}

function newWorld(): World {
  return {
    files: new Map(
      [...initialFiles].map(([path, content]) => [path, Buffer.from(content)]),
    ),
    blobs: new Map(),
    trees: new Map(),
    commits: new Map(),
    head: firstHead,
    createdBranches: new Set(),
    configuredBranches: new Set(),
    serial: 0,
    dispatches: [],
  }
}

function nextId(world: World, kind: string) {
  world.serial += 1
  return sha1(`fake-${kind}:${world.serial}`)
}

function account(login: string) {
  return {
    id: login === 'studio' ? 2 : 1,
    login,
    type: 'Organization',
  }
}

function repository(name = 'fixture') {
  const id = fixtureRepositories.indexOf(name) + 1
  return {
    id,
    node_id: `fixture-node-${id}`,
    name,
    full_name: `pagescms/${name}`,
    private: name.startsWith('private-'),
    default_branch: 'main',
    updated_at: '2026-08-20T00:00:00Z',
    owner: account('pagescms'),
    permissions: { admin: false, push: true, pull: true },
  }
}

function installation(id: number, login: string, selection: 'all' | 'selected') {
  return {
    id,
    repository_selection: selection,
    account: account(login),
    suspended_at: null,
  }
}

function branches(world: World, repositoryName: string) {
  return repositoryName === 'fixture'
    ? [
        'alpha',
        'beta',
        'delta',
        'gamma',
        'main',
        'preview',
        'release',
        'unconfigured',
        'malformed-config',
        ...world.createdBranches,
      ]
    : ['main']
}

/** The entries directly inside `path`: directories first, then files. */
function children(files: Files, path: string) {
  const prefix = path ? `${path}/` : ''
  const directories = new Set<string>()
  const direct: Array<{ name: string; path: string; content: Buffer }> = []
  for (const [name, content] of files) {
    if (!name.startsWith(prefix)) continue
    const remainder = name.slice(prefix.length)
    if (!remainder) continue
    if (remainder.includes('/')) directories.add(remainder.split('/')[0])
    else direct.push({ name: remainder, path: name, content })
  }
  return {
    directories: [...directories].map((name) => ({
      name,
      path: `${prefix}${name}`,
    })),
    files: direct,
  }
}

function contentsListing(
  world: World,
  path: string,
  repositoryName: string,
  assetOrigin: string,
) {
  const asset = (key: string | number) =>
    `${assetOrigin}/favicon.svg?asset=${encodeURIComponent(String(key))}`
  if (path === 'public/images/pagination-test') {
    return Array.from({ length: 205 }, (_, index) => {
      const name = `image-${String(index + 1).padStart(3, '0')}.svg`
      return {
        name,
        path: `${path}/${name}`,
        type: 'file',
        sha: sha1(`fake-pagination:${index}`),
        size: 128,
        download_url: asset(index),
      }
    })
  }
  if (/^public\/images\/perf-\d+$/.test(path)) {
    return ['hero.svg', 'cover.svg'].map((name) => ({
      name,
      path: `${path}/${name}`,
      type: 'file',
      sha: sha1(`fake-performance:${name}`),
      size: 128,
      download_url: asset(`${repositoryName}/${path}/${name}`),
    }))
  }
  const found = children(world.files, path)
  return [
    ...found.directories.map((directory) => ({
      name: directory.name,
      path: directory.path,
      type: 'dir',
      sha: directorySha(directory.path),
      size: 0,
      download_url: null,
    })),
    ...found.files.map((file) => ({
      name: file.name,
      path: file.path,
      type: 'file',
      sha: blobSha(file.content),
      size: file.content.length,
      download_url: asset(`${repositoryName}/${file.path}`),
    })),
  ]
}

function treeEntries(files: Files, prefix: string, recursive: boolean) {
  const entries: Array<Record<string, unknown>> = []
  const walk = (path: string) => {
    const found = children(files, path)
    const relative = (full: string) =>
      prefix ? full.slice(prefix.length + 1) : full
    for (const directory of found.directories) {
      entries.push({
        path: relative(directory.path),
        mode: '040000',
        type: 'tree',
        sha: directorySha(directory.path),
      })
      if (recursive) walk(directory.path)
    }
    for (const file of found.files)
      entries.push({
        path: relative(file.path),
        mode: '100644',
        type: 'blob',
        sha: blobSha(file.content),
        size: file.content.length,
      })
  }
  walk(prefix)
  return entries
}

/** The directory a tree id names, or the root for a branch, a commit or the root tree. */
function treePrefix(files: Files, id: string) {
  const seen = new Set<string>()
  for (const name of files.keys()) {
    const parts = name.split('/')
    for (let depth = 1; depth < parts.length; depth += 1)
      seen.add(parts.slice(0, depth).join('/'))
  }
  for (const path of seen) if (directorySha(path) === id) return path
  return ''
}

function decodePath(encoded: string) {
  return encoded.split('/').map(decodeURIComponent).join('/')
}

async function readBody(request: IncomingMessage) {
  const chunks: Array<Buffer> = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

export async function startFakeGitHub(
  options: FakeGitHubOptions = {},
): Promise<FakeGitHub> {
  const assetOrigin = options.assetOrigin ?? 'http://127.0.0.1:3100'
  const worlds = new Map<string, World>()

  function worldFor(scope: string) {
    let world = worlds.get(scope)
    if (!world) {
      world = newWorld()
      worlds.set(scope, world)
    }
    return world
  }

  function record(scope: string, method: string, url: URL) {
    if (!options.metricsPath) return
    if (
      url.pathname !== '/graphql' &&
      !/^\/repositories\/[1-4]\/contents\/public\/images(?:\/|$)/.test(
        url.pathname,
      )
    )
      return
    appendFileSync(
      `${options.metricsPath}.${scope}`,
      `${JSON.stringify({ method, path: url.pathname, search: url.search })}\n`,
    )
  }

  async function handle(request: IncomingMessage): Promise<Reply> {
    const url = new URL(request.url ?? '/', 'http://fake-github')
    const method = request.method ?? 'GET'
    const authorization = String(request.headers.authorization ?? '')
    const scope =
      authorization.match(/:([0-9a-f-]{36})$/)?.[1] ??
      String(request.headers['x-pagescms-e2e-scope'] ?? 'default')
    const text = method === 'GET' ? '' : await readBody(request)
    const body = () => JSON.parse(text) as Record<string, any>

    if (url.pathname === '/__fake/reset' && method === 'POST') {
      worlds.delete(url.searchParams.get('scope') ?? scope)
      return { status: 204 }
    }

    record(scope, method, url)
    const world = worldFor(scope)
    if (url.pathname === '/__fake/dispatches' && method === 'GET')
      return json(world.dispatches)

    // ---- github.com ----------------------------------------------------------------------
    if (url.pathname === '/login/oauth/access_token' && method === 'POST') {
      const code = new URLSearchParams(text).get('code')
      if (!code || code === 'bad-code')
        return json({
          error: 'bad_verification_code',
          error_description: 'The code passed is incorrect or expired.',
        })
      // The code is the token the user signs in with, so a test picks its accounts.
      return json({ access_token: code, scope: '', token_type: 'bearer' })
    }

    // ---- The signed-in user and the App ---------------------------------------------------
    if (url.pathname === '/user')
      return json({
        id: 1,
        login: 'pagescms',
        name: 'Playwright Editor',
        avatar_url: null,
      })
    if (url.pathname === '/user/emails')
      return json([
        {
          email: 'editor@example.com',
          primary: true,
          verified: true,
          visibility: 'private',
        },
      ])
    if (url.pathname === '/user/installations') {
      if (authorization.includes('empty-accounts-token'))
        return json({ total_count: 0, installations: [] })
      if (authorization.includes('slow-installations-token'))
        await new Promise((resolve) => setTimeout(resolve, 3000))
      if (authorization.includes('many-installations-token'))
        return json({
          total_count: 11,
          installations: Array.from({ length: 11 }, (_, index) =>
            installation(index + 1, index ? `account-${index + 1}` : 'pagescms', 'selected'),
          ),
        })
      if (authorization.includes('multi-account-projects-token'))
        return json({
          total_count: 2,
          installations: [
            installation(1, 'pagescms', 'all'),
            installation(2, 'studio', 'selected'),
          ],
        })
      return json({
        total_count: 1,
        installations: [
          installation(
            1,
            'pagescms',
            authorization.includes('searchable-repositories-token')
              ? 'all'
              : 'selected',
          ),
        ],
      })
    }
    if (url.pathname === '/user/installations/1/repositories') {
      if (authorization.includes('empty-repositories-token'))
        return json({ total_count: 0, repositories: [] })
      const repositories = fixtureRepositories.map((name) => repository(name))
      return json({ total_count: repositories.length, repositories })
    }
    if (
      url.pathname === '/user/installations/2/repositories' &&
      authorization.includes('multi-account-projects-token')
    )
      return json({
        total_count: 1,
        repositories: [
          {
            ...repository(),
            id: 101,
            name: 'studio-project',
            full_name: 'studio/studio-project',
            owner: account('studio'),
          },
        ],
      })
    if (url.pathname === '/search/repositories') {
      const keyword = (url.searchParams.get('q') ?? '')
        .split(' in:name')[0]
        .trim()
        .toLowerCase()
      const repositories = fixtureRepositories.map((name) => repository(name))
      if (authorization.includes('searchable-repositories-token'))
        repositories.push(
          { ...repository(), id: 105, name: 'recent-project' },
          { ...repository(), id: 106, name: 'remote-project' },
        )
      const matches = repositories.filter((item) =>
        item.name.toLowerCase().includes(keyword),
      )
      return json({
        total_count: matches.length,
        incomplete_results: false,
        items: matches.slice(
          0,
          Number(url.searchParams.get('per_page') ?? '5'),
        ),
      })
    }
    const appInstallation = url.pathname.match(
      /^\/app\/installations\/(\d+)(\/access_tokens)?$/,
    )
    if (appInstallation) {
      const id = Number(appInstallation[1])
      if (!appInstallation[2])
        return json(installation(id, id === 2 ? 'studio' : 'pagescms', 'all'))
      if (method === 'POST')
        return json(
          {
            token: `installation-${id}-token:${scope}`,
            expires_at: new Date(Date.now() + 3_600_000)
              .toISOString()
              .replace(/\.\d+Z$/, 'Z'),
          },
          201,
        )
    }

    // ---- GraphQL: file texts at a revision ------------------------------------------------
    if (url.pathname === '/graphql' && method === 'POST') {
      const variables = (body().variables ?? {}) as Record<string, unknown>
      const expressions = Object.entries(variables).filter(([name]) =>
        /^exp\d+$/.test(name),
      )
      return json({
        data: {
          repository: Object.fromEntries(
            expressions.map(([name, value]) => {
              const expression = String(value)
              const path = expression.slice(expression.indexOf(':') + 1)
              const file = world.files.get(path)
              return [
                name.replace('exp', 'file'),
                file
                  ? {
                      oid: blobSha(file),
                      byteSize: file.length,
                      text: file.toString('utf8'),
                      isBinary: false,
                      isTruncated: false,
                    }
                  : null,
              ]
            }),
          ),
        },
      })
    }

    // ---- Repositories ---------------------------------------------------------------------
    let pathname = url.pathname
    const bound = pathname.match(/^\/repositories\/(\d+)(\/.*)?$/)
    if (bound) {
      const name = fixtureRepositories[Number(bound[1]) - 1]
      if (!name) return notFound()
      pathname = `/repos/pagescms/${name}${bound[2] ?? ''}`
    }
    if (pathname === '/repos/pagescms/access-denied-fixture') return notFound()
    if (pathname === '/repos/previous-owner/previous-fixture')
      return json(repository('fixture'))
    const installed = pathname.match(/^\/repos\/([^/]+)\/[^/]+\/installation$/)
    if (installed)
      return json(installation(30, decodeURIComponent(installed[1]), 'all'))

    const matched = pathname.match(/^\/repos\/pagescms\/([^/]+)(?:\/(.*))?$/)
    const name = matched?.[1]
    const route = matched?.[2] ?? ''
    if (name && fixtureRepositories.includes(name)) {
      if (route === '') return json(repository(name))
      if (route === 'branches')
        return json(
          branches(world, name).map((branch) => ({
            name: branch,
            commit: { sha: world.head },
            protected: false,
          })),
        )

      if (route.startsWith('contents/')) {
        const path = decodePath(route.slice('contents/'.length))
        if (method === 'GET') {
          const ref = url.searchParams.get('ref')
          if (
            ref &&
            !branches(world, name).includes(ref) &&
            ref !== world.head &&
            ref !== firstHead &&
            !world.commits.has(ref)
          )
            return notFound(`No commit found for the ref ${ref}`)
          if (
            path === '.pages.yml' &&
            ref === 'unconfigured' &&
            !world.configuredBranches.has('unconfigured')
          )
            return notFound()
          const file =
            path === '.pages.yml' &&
            ref === 'malformed-config' &&
            !world.configuredBranches.has('malformed-config')
              ? Buffer.from('content: [')
              : world.files.get(path)
          if (file) {
            const sha = blobSha(file)
            if (request.headers.accept === 'application/vnd.github.raw') {
              const etag = `"${sha}"`
              return request.headers['if-none-match'] === etag
                ? { status: 304, headers: { etag } }
                : { status: 200, headers: { etag }, body: file }
            }
            return json({
              type: 'file',
              name: path.split('/').at(-1),
              path,
              sha,
              size: file.length,
              encoding: 'base64',
              content: file.toString('base64'),
            })
          }
          const entries = contentsListing(world, path, name, assetOrigin)
          return entries.length ? json(entries) : notFound()
        }
        if (method === 'PUT') {
          const sent = body()
          const existing =
            path === '.pages.yml' &&
            sent.branch === 'unconfigured' &&
            !world.configuredBranches.has('unconfigured')
              ? undefined
              : world.files.get(path)
          if (existing && sent.sha === undefined)
            return json(
              { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' },
              422,
            )
          if (
            sent.sha !== undefined &&
            (!existing || sent.sha !== blobSha(existing))
          )
            return json(
              { message: `${path} does not match ${sent.sha}` },
              409,
            )
          const content = Buffer.from(String(sent.content), 'base64')
          if (path === '.pages.yml')
            world.configuredBranches.add(sent.branch ?? 'main')
          world.files.set(path, content)
          world.head = nextId(world, 'commit')
          world.commits.set(world.head, new Map(world.files))
          return json(
            {
              content: {
                name: path.split('/').at(-1),
                path,
                sha: blobSha(content),
                size: content.length,
              },
              commit: { sha: world.head },
            },
            existing ? 200 : 201,
          )
        }
        if (method === 'DELETE') {
          if (!world.files.delete(path)) return notFound()
          world.head = nextId(world, 'commit')
          world.commits.set(world.head, new Map(world.files))
          return json({ content: null, commit: { sha: world.head } })
        }
      }

      if (route.startsWith('git/ref/heads/') && method === 'GET') {
        const branch = decodePath(route.slice('git/ref/heads/'.length))
        if (!branches(world, name).includes(branch)) return notFound()
        return json({
          ref: `refs/heads/${branch}`,
          object: { type: 'commit', sha: world.head },
        })
      }
      if (route === 'git/refs' && method === 'POST') {
        const { ref, sha } = body()
        world.createdBranches.add(String(ref).replace('refs/heads/', ''))
        return json({ ref, object: { type: 'commit', sha } }, 201)
      }
      if (route.startsWith('git/refs/heads/') && method === 'PATCH') {
        const branch = decodePath(route.slice('git/refs/heads/'.length))
        if (!branches(world, name).includes(branch)) return notFound()
        const { sha } = body()
        const snapshot = world.commits.get(sha)
        if (!snapshot) return json({ message: 'Object does not exist' }, 422)
        world.files = new Map(snapshot)
        world.head = sha
        return json({
          ref: `refs/heads/${branch}`,
          object: { type: 'commit', sha },
        })
      }

      if (route === 'git/blobs' && method === 'POST') {
        const sent = body()
        const content = Buffer.from(
          String(sent.content),
          sent.encoding === 'base64' ? 'base64' : 'utf8',
        )
        const sha = blobSha(content)
        world.blobs.set(sha, content)
        return json({ sha }, 201)
      }
      if (route.startsWith('git/blobs/') && method === 'GET') {
        const sha = route.slice('git/blobs/'.length)
        const content =
          world.blobs.get(sha) ??
          [...world.files.values()].find((file) => blobSha(file) === sha)
        if (!content) return notFound()
        return json({
          sha,
          size: content.length,
          encoding: 'base64',
          content: content.toString('base64'),
        })
      }

      if (route.startsWith('git/trees/') && method === 'GET') {
        const id = decodePath(route.slice('git/trees/'.length))
        const files = world.commits.get(id) ?? world.trees.get(id) ?? world.files
        const prefix = treePrefix(files, id)
        return json({
          sha: prefix ? id : sha1(`fake-root:${world.head}`),
          truncated: false,
          tree: treeEntries(files, prefix, url.searchParams.has('recursive')),
        })
      }
      if (route === 'git/trees' && method === 'POST') {
        const sent = body() as {
          tree: Array<{ path: string; sha: string | null }>
        }
        const next = new Map(world.files)
        for (const entry of sent.tree) {
          if (entry.sha === null) {
            next.delete(entry.path)
            continue
          }
          const source =
            world.blobs.get(entry.sha) ??
            [...world.files.values()].find(
              (file) => blobSha(file) === entry.sha,
            )
          if (!source)
            return json({ message: 'tree.sha is not a valid blob' }, 422)
          next.set(entry.path, source)
        }
        const sha = nextId(world, 'tree')
        world.trees.set(sha, next)
        return json({ sha }, 201)
      }
      if (route === 'git/commits' && method === 'POST') {
        const tree = world.trees.get(String(body().tree))
        if (!tree) return json({ message: 'Tree SHA does not exist' }, 422)
        const sha = nextId(world, 'commit')
        world.commits.set(sha, tree)
        return json({ sha }, 201)
      }

      if (route === 'commits' && method === 'GET') {
        const path = url.searchParams.get('path')
        const count =
          path === 'content/groups.json'
            ? 23
            : path === 'content/raw.ts'
              ? 20
              : path === '.pages.yml' &&
                  url.searchParams.get('sha') === 'preview'
                ? 13
                : 0
        const page = Number(url.searchParams.get('page') ?? '1')
        const limit = Number(url.searchParams.get('per_page') ?? '30')
        return json(
          Array.from({ length: count }, (_, index) => ({
            sha: sha1(`fake-history:${index + 1}`),
            html_url: `https://github.com/pagescms/fixture/commit/history-${index + 1}`,
            commit: {
              message: `Update ${index + 1}`,
              author: {
                name: `History author ${index + 1}`,
                date: '2026-10-12T00:00:00Z',
              },
            },
            author: null,
          })).slice((page - 1) * limit, page * limit),
        )
      }

      const workflow = route.match(
        /^actions\/workflows\/([^/]+)\/(dispatches|runs)$/,
      )
      if (workflow) {
        if (decodeURIComponent(workflow[1]) !== 'deploy.yml') return notFound()
        if (workflow[2] === 'dispatches' && method === 'POST') {
          const { ref, inputs } = body()
          world.dispatches.push({ workflow: decodeURIComponent(workflow[1]), ref, inputs: inputs ?? {} })
          return { status: 204 }
        }
        if (workflow[2] === 'runs' && method === 'GET')
          return json({ total_count: 0, workflow_runs: [] })
      }
      if (/^actions\/runs\/\d+(\/cancel)?$/.test(route)) return notFound()
    }

    return json(
      { message: `Unhandled fake GitHub request: ${method} ${url.pathname}` },
      500,
    )
  }

  const server = createServer(
    (request: IncomingMessage, response: ServerResponse) => {
      handle(request)
        .catch((error: unknown) =>
          json({ message: `Fake GitHub failed: ${String(error)}` }, 500),
        )
        .then((reply) => {
          response.writeHead(reply.status, reply.headers)
          response.end(reply.body)
        })
    },
  )
  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 0, '127.0.0.1', resolve),
  )
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fake = await startFakeGitHub({
    port: Number(process.env.FAKE_GITHUB_PORT ?? '0'),
    metricsPath: process.env.FAKE_GITHUB_METRICS_PATH,
    assetOrigin: process.env.FAKE_GITHUB_ASSET_ORIGIN,
  })
  console.log(`fake GitHub listening on ${fake.url}`)
}
