// A fake mail service for the browser tests: a loopback HTTP server shaped like the Resend
// API the Directory sends through (`POST /emails` with a bearer key), which keeps what it
// was sent so a test can read it back. The Directory reaches it because its mail base URL
// is configuration. Test-only; nothing here ships.
//
// Reading back:
//   GET    /__fake/messages?to=<address>   messages to that address, oldest first
//   DELETE /__fake/messages?to=<address>   forget them (all messages without `to`)
// A recipient containing `bounce` is refused with 422, and one containing `throttle`
// with 429 and `retry-after: 1`, so the outbox's failure paths can be driven.
//
// Run: `node e2e/fake-mail/server.ts` (FAKE_MAIL_PORT), or call `startFakeMail` from a
// test setup.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface SentMessage {
  id: string
  from: string
  to: Array<string>
  subject: string
  html: string | null
  text: string | null
  headers: Record<string, string>
  receivedAt: string
}

export interface FakeMail {
  url: string
  /** Messages sent to `to`, oldest first. */
  messages: (to?: string) => Array<SentMessage>
  close: () => Promise<void>
}

interface Reply {
  status: number
  headers?: Record<string, string>
  body?: unknown
}

async function readBody(request: IncomingMessage) {
  const chunks: Array<Buffer> = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

function refusal(status: number, name: string, message: string): Reply {
  return { status, body: { statusCode: status, name, message } }
}

export async function startFakeMail(
  options: { port?: number } = {},
): Promise<FakeMail> {
  let sent: Array<SentMessage> = []
  const messages = (to?: string) =>
    to
      ? sent.filter((message) =>
          message.to.some((item) => item.toLowerCase() === to.toLowerCase()),
        )
      : [...sent]

  async function handle(request: IncomingMessage): Promise<Reply> {
    const url = new URL(request.url ?? '/', 'http://fake-mail')
    const method = request.method ?? 'GET'
    const to = url.searchParams.get('to') ?? undefined

    if (url.pathname === '/__fake/messages' && method === 'GET')
      return { status: 200, body: messages(to) }
    if (url.pathname === '/__fake/messages' && method === 'DELETE') {
      const dropped = new Set(messages(to))
      sent = sent.filter((message) => !dropped.has(message))
      return { status: 204 }
    }

    if (url.pathname === '/emails' && method === 'POST') {
      if (!/^Bearer \S+$/.test(String(request.headers.authorization ?? '')))
        return refusal(401, 'missing_api_key', 'Missing API key')
      let mail: Record<string, unknown>
      try {
        mail = JSON.parse(await readBody(request)) as Record<string, unknown>
      } catch {
        return refusal(422, 'validation_error', 'The body is not JSON')
      }
      const recipients = (Array.isArray(mail.to) ? mail.to : [mail.to]).filter(
        (item): item is string => typeof item === 'string' && item.length > 0,
      )
      for (const field of ['from', 'subject'])
        if (typeof mail[field] !== 'string' || mail[field] === '')
          return refusal(422, 'missing_required_field', `Missing \`${field}\` field`)
      if (recipients.length === 0)
        return refusal(422, 'missing_required_field', 'Missing `to` field')
      if (typeof mail.html !== 'string' && typeof mail.text !== 'string')
        return refusal(422, 'missing_required_field', 'Missing `html` or `text` field')
      if (recipients.some((item) => item.includes('throttle')))
        return {
          ...refusal(429, 'rate_limit_exceeded', 'Too many requests'),
          headers: { 'retry-after': '1' },
        }
      if (recipients.some((item) => item.includes('bounce')))
        return refusal(422, 'validation_error', 'Invalid `to` field')
      const message: SentMessage = {
        id: randomUUID(),
        from: mail.from as string,
        to: recipients,
        subject: mail.subject as string,
        html: typeof mail.html === 'string' ? mail.html : null,
        text: typeof mail.text === 'string' ? mail.text : null,
        headers: (mail.headers ?? {}) as Record<string, string>,
        receivedAt: new Date().toISOString(),
      }
      sent.push(message)
      return { status: 200, body: { id: message.id } }
    }

    return refusal(404, 'not_found', `Unhandled fake mail request: ${method} ${url.pathname}`)
  }

  const server = createServer(
    (request: IncomingMessage, response: ServerResponse) => {
      handle(request)
        .catch((error: unknown) =>
          refusal(500, 'internal_server_error', String(error)),
        )
        .then((reply) => {
          response.writeHead(reply.status, {
            'content-type': 'application/json; charset=utf-8',
            ...reply.headers,
          })
          response.end(
            reply.body === undefined ? undefined : JSON.stringify(reply.body),
          )
        })
    },
  )
  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 0, '127.0.0.1', resolve),
  )
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    messages,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fake = await startFakeMail({
    port: Number(process.env.FAKE_MAIL_PORT ?? '0'),
  })
  console.log(`fake mail listening on ${fake.url}`)
}
