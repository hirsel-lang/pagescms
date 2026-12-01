import type { Page, WebSocketRoute } from '@playwright/test'

import { Frame as Frames } from '../web/src/place/sdk/client/protocol/frame.js'

// The SPA reads every view and makes every call over a Place's wire (docs/DESIGN.md §2.6), so
// a test that used to intercept `/api/*` requests controls the wire instead: it counts the
// sockets a Place opened, and can hold or delay what the Place sends to the page.

export const DIRECTORY_WIRE = /\/hirsel$/
export const REPO_WIRE = /\/place\/[^/]+\/hirsel$/

type Frame = string | Buffer

/** What `intercept` withholds: the page's calls, or its view subscriptions (reads). */
export type Withheld = 'calls' | 'reads'

/** The SDK frame `frame` carries, when it decodes. */
function decoded(frame: Frame): ReturnType<typeof Frames.decode> | undefined {
  if (typeof frame === 'string') return undefined
  try {
    return Frames.decode(new Uint8Array(frame))
  } catch {
    return undefined
  }
}

export interface PlaceWire {
  /** Sockets the page opened to this Place since the route was installed. */
  readonly opened: number
  /** Delays every frame the Place sends to the page by `ms` until set back to 0. */
  delay(ms: number): void
  /** Queues frames the Place sends until the returned `release` runs (in order). */
  hold(): { release(): void }
  /** Closes the open sockets as a dropped connection would. */
  drop(): void
  /**
   * Withholds the page's calls (or, with `'reads'`, its view subscriptions) so what is asked
   * now has not reached the Place: `forward` sends the withheld frames on. `fail` discards
   * them: a withheld call ends unsettled as a lost request would (the sockets drop), and a
   * withheld read is answered `Ended(Refused(Overloaded))`, as a Place that could not serve it.
   */
  intercept(what?: Withheld): { forward(): void; fail(): void }
}

/** Proxies a Place's wire through the test so it can be observed and slowed. */
export async function placeWire(page: Page, url: RegExp): Promise<PlaceWire> {
  let opened = 0
  let delayMs = 0
  let held: [WebSocketRoute, Frame][] | undefined
  let withheld:
    | { what: Withheld; frames: [WebSocketRoute, (frame: Frame) => void, Frame][] }
    | undefined
  const sockets = new Set<WebSocketRoute>()
  let chain = Promise.resolve()
  const deliver = (socket: WebSocketRoute, frame: Frame) => {
    if (held) return void held.push([socket, frame])
    const wait = delayMs
    chain = chain.then(async () => {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
      socket.send(frame)
    })
  }
  await page.routeWebSocket(url, (socket) => {
    opened++
    sockets.add(socket)
    const server = socket.connectToServer()
    const send = (frame: Frame) => server.send(frame)
    socket.onMessage((frame) => {
      const tag = withheld && decoded(frame)?.tag
      if (withheld && tag === (withheld.what === 'reads' ? 'Subscribe' : 'Call'))
        return void withheld.frames.push([socket, send, frame])
      send(frame)
    })
    server.onMessage((frame) => deliver(socket, frame))
    socket.onClose((code, reason) => {
      sockets.delete(socket)
      void server.close({ code, reason })
    })
    server.onClose((code, reason) => {
      sockets.delete(socket)
      void socket.close({ code, reason })
    })
  })
  return {
    get opened() {
      return opened
    },
    delay(ms) {
      delayMs = ms
    },
    hold() {
      held ??= []
      return {
        release() {
          const frames = held ?? []
          held = undefined
          for (const [socket, frame] of frames) deliver(socket, frame)
        },
      }
    },
    drop() {
      for (const socket of sockets)
        void socket.close({ code: 1011, reason: 'dropped' })
    },
    intercept(what = 'calls') {
      withheld ??= { what, frames: [] }
      return {
        forward() {
          const frames = withheld?.frames ?? []
          withheld = undefined
          for (const [, send, frame] of frames) send(frame)
        },
        fail: () => {
          const frames = withheld?.frames ?? []
          withheld = undefined
          if (what === 'calls') {
            for (const socket of sockets)
              void socket.close({ code: 1011, reason: 'dropped' })
            return
          }
          for (const [socket, , frame] of frames) {
            const read = decoded(frame)
            if (read?.tag !== 'Subscribe') continue
            const ended = Frames.encode({
              tag: 'Ended',
              values: [read.values[0], { tag: 'Refused', value: { tag: 'Overloaded' } }],
            })
            deliver(socket, Buffer.from(ended))
          }
        },
      }
    },
  }
}
