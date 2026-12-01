import type { Page, WebSocketRoute } from '@playwright/test'

// The SPA reads every view and makes every call over a Place's wire (docs/DESIGN.md §2.6), so
// a test that used to intercept `/api/*` requests controls the wire instead: it counts the
// sockets a Place opened, and can hold or delay what the Place sends to the page.

export const DIRECTORY_WIRE = /\/hirsel$/
export const REPO_WIRE = /\/place\/[^/]+\/hirsel$/

type Frame = string | Buffer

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
   * Withholds what the page sends to the Place, so a call made now has not reached it:
   * `forward` sends the withheld frames on; `fail` discards them and drops the sockets, so the
   * call ends unsettled as a lost request would.
   */
  intercept(): { forward(): void; fail(): void }
}

/** Proxies a Place's wire through the test so it can be observed and slowed. */
export async function placeWire(page: Page, url: RegExp): Promise<PlaceWire> {
  let opened = 0
  let delayMs = 0
  let held: [WebSocketRoute, Frame][] | undefined
  let withheld: [(frame: Frame) => void, Frame][] | undefined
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
    socket.onMessage((frame) =>
      withheld ? void withheld.push([send, frame]) : send(frame),
    )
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
    intercept() {
      withheld ??= []
      return {
        forward() {
          const frames = withheld ?? []
          withheld = undefined
          for (const [send, frame] of frames) send(frame)
        },
        fail: () => {
          withheld = undefined
          for (const socket of sockets)
            void socket.close({ code: 1011, reason: 'dropped' })
        },
      }
    },
  }
}
