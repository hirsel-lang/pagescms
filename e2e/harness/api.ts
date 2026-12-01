// The `/api` routes the SPA reads from its Directory (docs/DESIGN.md §3.3, §2.6): the session
// and the per-Place tokens. Test-only: the signed-in user is chosen by the `pagescms-e2e-user`
// cookie (`e2e/editors.ts`), else the primary fixture user, and every Repo token admits its
// user in the Repo first, as the Directory's `token` call does. A user with a `role` is a
// member admitted through the installation; the stack adds their membership row.
import { createServer, type IncomingMessage, type Server } from 'node:http'

import type { Executor } from './executor.ts'
import type { PlaceClient } from './place.ts'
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

function signedIn(cookie: string | undefined) {
  const chosen = cookie
    ?.split(';')
    .map((part) => part.trim().split('='))
    .find(([name]) => name === USER_COOKIE)?.[1]
  return USERS.find((candidate) => candidate.uid === chosen) ?? USERS[0]
}

/** An event a push webhook would have recorded: an edit of `path` in the `posts` collection. */
export interface ActivitySeed {
  path: string
  atMs: number
}

async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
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
