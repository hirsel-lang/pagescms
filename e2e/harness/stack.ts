// The M0 browser gate's back end (docs/DESIGN.md §2.9): the fake GitHub, the two dev Places
// under `hirsel dev`, the `/api` routes a Directory would serve, and the executor that plays
// the Directory side of the Repo's queue. Playwright's global setup starts it.
//
// Vite proxies `/api`, `/hirsel` and `/place/<key>` to the harness's fixed ports (ports.ts).
import { spawn, type ChildProcess } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer as createTcpServer, connect, type Server as TcpServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { startFakeGitHub } from '../fake-github/server.ts'
import { startApi, USERS } from './api.ts'
import { startExecutor, REPO_ID } from './executor.ts'
import { openPlace, type PlaceClient } from './place.ts'
import { PORTS } from './ports.ts'
import { createIssuer } from './tokens.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DEV = join(ROOT, 'e2e/dev')
const SDK = join(DEV, 'sdk')
const WEB_SDK = join(ROOT, 'web/src/place/sdk')

/**
 * Makes `to` a copy of `from` without a moment in which a file of both is missing: the web
 * server is already serving `to` when the stack starts, and an import it resolves while the
 * tree is absent stays failed for the rest of the run.
 */
function replaceTree(from: string, to: string) {
  mkdirSync(to, { recursive: true })
  cpSync(from, to, { recursive: true, force: true })
  const prune = (dir: string, source: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const there = join(source, entry.name)
      if (!existsSync(there)) rmSync(join(dir, entry.name), { recursive: true, force: true })
      else if (entry.isDirectory()) prune(join(dir, entry.name), there)
    }
  }
  prune(to, from)
}

/**
 * The dev workspace cannot reach the root members (paths stay inside a workspace), so the
 * shared packages are copied in before every run; the copies are ignored by git.
 */
function syncMembers() {
  for (const [from, to] of [
    ['iface', 'iface'],
    ['kernel/repo', 'kernel/repo'],
  ]) {
    rmSync(join(DEV, to), { recursive: true, force: true })
    cpSync(join(ROOT, from), join(DEV, to), {
      recursive: true,
      filter: (path) => !/\/\.hirsel-(core|dev)(\/|$)/.test(path),
    })
  }
}

function relay(port: number, target: () => string): Promise<TcpServer> {
  const server = createTcpServer((socket) => {
    const [host, targetPort] = target().split(':')
    const upstream = connect(Number(targetPort), host)
    socket.pipe(upstream).pipe(socket)
    const end = () => {
      socket.destroy()
      upstream.destroy()
    }
    socket.on('error', end)
    upstream.on('error', end)
  })
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, '127.0.0.1', () => done(server))
  })
}

function address(member: string): string | undefined {
  const file = join(DEV, member, '.hirsel-dev/addresses.json')
  if (!existsSync(file)) return undefined
  return (JSON.parse(readFileSync(file, 'utf8')) as { public: string }).public
}

async function until<T>(what: string, probe: () => T | undefined, ms: number): Promise<T> {
  const deadline = Date.now() + ms
  for (;;) {
    const value = probe()
    if (value !== undefined) return value
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`)
    await new Promise((done) => setTimeout(done, 250))
  }
}

export interface Stack {
  stop(): Promise<void>
}

export async function startStack(options: { hirsel: string; log: (line: string) => void }): Promise<Stack> {
  syncMembers()
  const issuer = createIssuer([join(DEV, 'repo'), join(DEV, 'directory')])
  rmSync(SDK, { recursive: true, force: true })
  const dev: ChildProcess = spawn(options.hirsel, ['dev', '--fresh'], {
    cwd: DEV,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let ended: string | undefined
  const failures: string[] = []
  for (const stream of [dev.stdout!, dev.stderr!])
    stream.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n')) {
        if (!line) continue
        options.log(line)
        if (/: (Failed|SdkFailed|NotStarted|PlaceCrashed)\b|"state":"SdkFailed"/.test(line))
          failures.push(line)
      }
    })
  dev.on('exit', (code) => {
    ended = `hirsel dev exited (${code})`
  })
  const closers: (() => Promise<unknown>)[] = []
  const stop = async () => {
    for (const close of closers.reverse()) await close().catch(() => undefined)
    if (!ended) {
      await new Promise<void>((done) => {
        const stopper = spawn(options.hirsel, ['dev', 'stop', 'repo'], { cwd: DEV, stdio: 'ignore' })
        stopper.on('exit', () => done())
      })
      await until('hirsel dev to stop', () => (ended ? true : undefined), 30_000).catch(() =>
        dev.kill('SIGTERM'),
      )
    }
  }
  try {
    const ready = (member: string) =>
      until(
        `the dev ${member} Place`,
        () => {
          if (ended) throw new Error(ended)
          if (failures.length) throw new Error(failures.join('\n'))
          return existsSync(join(SDK, member, 'entries.js')) ? address(member) : undefined
        },
        900_000,
      )
    const repoAddress = await ready('repo')
    const directoryAddress = await ready('directory')
    replaceTree(SDK, WEB_SDK)

    const github = await startFakeGitHub({ port: PORTS.github })
    closers.push(() => github.close())
    for (const [port, member] of [
      [PORTS.directory, 'directory'],
      [PORTS.repo, 'repo'],
    ] as const) {
      const server = await relay(port, () => address(member) ?? '127.0.0.1:1')
      closers.push(() => new Promise((done) => server.close(done)))
    }

    const open = (program: 'repo' | 'directory', at: string): Promise<PlaceClient> =>
      openPlace({ sdk: SDK, program, address: at, audience: program, issuer })
    const directory = await open('directory', directoryAddress)
    closers.push(() => directory.close())
    const repo = await open('repo', repoAddress)
    closers.push(() => repo.close())

    for (const user of USERS) await directory.call('harness.user', user.directory)
    const facts = { owner_id: 1n, owner: 'pagescms', name: 'fixture', default_branch: 'main' }
    await repo.call('directory.tick', { now_ms: BigInt(Date.now()), repo_id: { id: REPO_ID } })
    await repo.call('directory.call', { tag: 'Identify', value: { ...facts, version: 1n } })
    const members = USERS.flatMap((user) =>
      user.role
        ? [
            {
              email: { lower: user.email },
              uid: { tag: 'Some', value: { ulid: user.uid } },
              name: { tag: 'Some', value: user.name },
              invited_by: { ulid: USERS[0].uid },
              installation_id: 1n,
              owner_id: facts.owner_id,
              role: user.role,
            },
          ]
        : [],
    )
    await repo.call('directory.call', {
      tag: 'CollabPut',
      values: [{ ulid: '01JE2E00000000000000000C01' }, members],
    })

    const executor = startExecutor({
      repo,
      github: github.url,
      onError: (error) => options.log(`executor: ${error instanceof Error ? error.message : String(error)}`),
    })
    closers.push(() => executor.stop())
    await executor.drain()

    const api = await startApi({ port: PORTS.api, issuer, repo, executor })
    closers.push(() => api.close())
    return { stop }
  } catch (error) {
    await stop()
    throw error
  }
}
