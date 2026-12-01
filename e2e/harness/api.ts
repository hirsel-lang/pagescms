// The `/api` routes the SPA reads from its Directory (docs/DESIGN.md §3.3, §2.6): the session
// and the per-Place tokens. Test-only: the signed-in user is chosen by the `pagescms-e2e-user`
// cookie (`e2e/editors.ts`), else the primary fixture user, and every Repo token admits its
// user in the Repo first, as the Directory's `token` call does. A user with a `role` is a
// member admitted through the installation; the stack adds their membership row.
import { createServer, type IncomingMessage, type Server } from 'node:http'

import type { Executor } from './executor.ts'
import { Refused, type PlaceClient } from './place.ts'
import type { Issuer } from './tokens.ts'

export const USER_COOKIE = 'pagescms-e2e-user'

interface FixtureUser {
  uid: string
  name: string
  email: string
  github: string
  /** The membership role of a member; a user without one is a manager. */
  role?: { entry: Ops; media: { write: boolean; replace: boolean; rename: boolean; delete: boolean }; actions: string[] }
}

interface Ops {
  create: boolean
  update: boolean
  rename: boolean
  delete: boolean
}

function user(fixture: FixtureUser) {
  return {
    ...fixture,
    directory: {
      id: { ulid: fixture.uid },
      name: fixture.name,
      email: { lower: fixture.email },
      image: '',
      github_username: { tag: 'Some', value: fixture.github },
    },
  }
}

/** The fixture project's editors: the one every test signs in as, and `anotherEditor`. */
export const USERS = [
  user({
    uid: '01JE2E00000000000000000001',
    name: 'Playwright Editor',
    email: 'editor@example.com',
    github: 'pagescms',
  }),
  user({
    uid: '01JE2E00000000000000000002',
    name: 'Second Editor',
    email: 'second@example.com',
    github: 'second-editor',
  }),
  user({
    uid: '01JE2E00000000000000000003',
    name: 'Uploads Member',
    email: 'uploads@example.com',
    github: 'uploads-member',
    role: {
      entry: { create: false, update: false, rename: false, delete: false },
      media: { write: true, replace: false, rename: false, delete: false },
      actions: [],
    },
  }),
] as const

/** The cookie value `/api/auth/sign-out` leaves: no user until a test picks one again. */
const SIGNED_OUT = 'signed-out'

function chosenUser(cookie: string | undefined) {
  return cookie
    ?.split(';')
    .map((part) => part.trim().split('='))
    .find(([name]) => name === USER_COOKIE)?.[1]
}

function signedIn(cookie: string | undefined) {
  const chosen = chosenUser(cookie)
  return USERS.find((candidate) => candidate.uid === chosen) ?? USERS[0]
}

/** An event a push webhook would have recorded: an edit of `path` in the `posts` collection. */
export interface ActivitySeed {
  path: string
  atMs: number
}

async function bytes(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

async function body(request: IncomingMessage): Promise<unknown> {
  return JSON.parse((await bytes(request)).toString('utf8'))
}

/** The Directory's limit on one upload's body (§5.4). */
const MEDIA_UPLOAD_LIMIT = 20_000_000

/** The status a Directory raw route answers for a Repo refusal. */
function statusOf(refusal: { tag: string }) {
  switch (refusal.tag) {
    case 'Unauthenticated':
      return 401
    case 'PermissionDenied':
      return 403
    case 'NotFound':
      return 404
    case 'Invalid':
      return 400
    case 'Conflict':
    case 'Stale':
      return 409
    case 'TooLarge':
      return 413
    case 'RateLimited':
      return 429
    default:
      return 503
  }
}

interface MediaGrant {
  path: string
  sha: { tag: 'None' } | { tag: 'Some'; value: { hex: string } }
  message: string
}

async function seedActivity(repo: PlaceClient, seeds: ActivitySeed[]) {
  const none = { tag: 'None' }
  for (const seed of seeds)
    await repo.call('harness.activity', {
      branch: 'main',
      at_ms: BigInt(seed.atMs),
      row: {
        kind: { tag: 'Edited' },
        area: { tag: 'Collection' },
        subject: 'posts',
        path: seed.path,
        previous_path: none,
        actor: none,
        actor_image: none,
        actor_id: none,
        title: none,
        commit_sha: none,
        origin: { tag: 'GitHub' },
      },
    })
}

export async function startApi(options: {
  port: number
  issuer: Issuer
  repo: PlaceClient
  executor: Executor
}): Promise<{ close(): Promise<void> }> {
  let version = BigInt(Date.now()) * 1000n
  const admit = (who: (typeof USERS)[number]) =>
    options.repo.call('directory.call', {
      tag: 'Admit',
      value: {
        uid: { ulid: who.uid },
        name: who.name,
        image: '',
        email: { lower: who.email },
        email_verified: true,
        github_login: { tag: 'Some', value: who.github },
        source: { tag: who.role ? 'Installation' : 'User' },
        version: ++version,
        good_until_ms: BigInt(Date.now() + 3_600_000),
      },
    })

  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const who = signedIn(request.headers.cookie)
    const send = (status: number, body: string | Buffer, type = 'application/json') => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
      response.end(body)
    }
    const answer = async () => {
      if (url.pathname === '/api/session' && chosenUser(request.headers.cookie) === SIGNED_OUT)
        return send(
          200,
          JSON.stringify({
            user: null,
            profileCompleted: false,
            isAdmin: false,
            methods: { github: true, google: false, email: true },
            locale: 'en',
          }),
        )
      if (url.pathname === '/api/session')
        return send(
          200,
          JSON.stringify({
            user: {
              id: who.uid,
              name: who.name,
              email: who.email,
              image: null,
              githubUsername: who.github,
            },
            profileCompleted: true,
            isAdmin: true,
            methods: { github: true, google: false, email: true },
            locale: 'en',
          }),
        )
      if (url.pathname === '/api/token') {
        const audience = url.searchParams.get('aud')
        if (audience === 'directory')
          return send(200, options.issuer.mint('directory', who.uid), 'application/jwt')
        if (audience === 'fixture') {
          await admit(who)
          return send(200, options.issuer.mint('repo', who.uid), 'application/jwt')
        }
        return send(404, JSON.stringify({ code: 'NOT_FOUND', message: `No Place ${audience}` }))
      }
      if (url.pathname === '/api/health') return send(200, '{"ok":true}')
      if (url.pathname === '/api/auth/sign-out' && request.method === 'POST') {
        response.setHeader('set-cookie', `${USER_COOKIE}=${SIGNED_OUT}; Path=/`)
        return send(200, '{"success":true}')
      }
      const media = /^\/api\/media\/([^/]+)\/([^/]+)\/(.+)$/.exec(url.pathname)
      if (media && request.method === 'PUT') {
        // §5.4: authorize with the Repo (which applies the root's rename, extension and path
        // policy), check the version the browser expects, commit, then patch the mirror.
        const [, , branchPart, pathPart] = media
        const branch = decodeURIComponent(branchPart)
        const path = pathPart.split('/').map(decodeURIComponent).join('/')
        if (Number(request.headers['content-length'] ?? 0) > MEDIA_UPLOAD_LIMIT)
          return send(413, JSON.stringify({ message: 'The file exceeds the 20 MB limit' }))
        const data = await bytes(request)
        if (data.length > MEDIA_UPLOAD_LIMIT)
          return send(413, JSON.stringify({ message: 'The file exceeds the 20 MB limit' }))
        const expected = request.headers['if-match']?.replace(/^(W\/)?"|"$/g, '')
        const key = url.searchParams.get('key')
        const rename = { keep: 'Keep', safe: 'Safe', random: 'Random' }[
          url.searchParams.get('rename') ?? ''
        ]
        const ask = {
          uid: { ulid: who.uid },
          branch,
          media: url.searchParams.get('name') ?? '',
          path,
          verb: { tag: expected ? 'Replace' : 'Write' },
          upload_key: key ? { tag: 'Some', value: key } : { tag: 'None' },
          rename: rename ? { tag: 'Some', value: { tag: rename } } : { tag: 'None' },
        }
        let grant: MediaGrant
        try {
          grant = (
            await options.repo.call<{ tag: 'Media'; value: MediaGrant }>('directory.call', {
              tag: 'AuthorizeMedia',
              value: ask,
            })
          ).value
        } catch (error) {
          if (!(error instanceof Refused)) throw error
          const reason = error.refusal.value
          return send(
            statusOf(error.refusal),
            JSON.stringify({ message: typeof reason === 'string' ? reason : error.refusal.tag }),
          )
        }
        const now = grant.sha.tag === 'Some' ? grant.sha.value.hex : undefined
        if (now !== expected)
          return send(expected ? 412 : 409, JSON.stringify({ path: grant.path, sha: now ?? null }))
        const sha = await options.executor.upload(branch, grant.path, data, grant.message, who.uid)
        return send(200, JSON.stringify({ path: grant.path, sha }))
      }
      if (url.pathname === '/api/e2e/activity' && request.method === 'POST') {
        await seedActivity(options.repo, (await body(request)) as ActivitySeed[])
        return send(204, '')
      }
      if (url.pathname === '/api/e2e/push' && request.method === 'POST') {
        const { branch, files, deliver } = (await body(request)) as {
          branch?: string
          files: Record<string, string | null>
          deliver?: boolean
        }
        await options.executor.push(branch ?? 'main', files, deliver ?? true)
        return send(204, '')
      }
      if (url.pathname === '/api/e2e/file' && request.method === 'GET') {
        const text = await options.executor.read(
          url.searchParams.get('branch') ?? 'main',
          url.searchParams.get('path') ?? '',
        )
        return send(200, JSON.stringify({ text }))
      }
      if (url.pathname === '/api/e2e/commit-gate' && request.method === 'POST') {
        const { mode } = (await body(request)) as { mode: 'hold' | 'release' | 'fail' }
        options.executor.gateCommit(mode)
        return send(204, '')
      }
      if (url.pathname === '/api/e2e/reset' && request.method === 'POST') {
        await options.executor.restore()
        await options.repo.call('harness.reset', undefined)
        return send(204, '')
      }
      if (url.pathname === '/api/e2e/forget' && request.method === 'POST') {
        const { path } = (await body(request)) as { path: string }
        await options.repo.call('harness.forget', { branch: 'main', path })
        return send(204, '')
      }
      return send(404, JSON.stringify({ code: 'NOT_FOUND', message: `${url.pathname} is not served by the e2e harness` }))
    }
    answer().catch((error: unknown) =>
      send(500, JSON.stringify({ message: error instanceof Error ? error.message : String(error) })),
    )
  })
  await new Promise<void>((done, fail) => {
    server.once('error', fail)
    server.listen(options.port, '127.0.0.1', done)
  })
  return { close: () => new Promise((done) => server.close(() => done())) }
}
