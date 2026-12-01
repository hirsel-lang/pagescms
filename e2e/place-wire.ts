import type { Page, WebSocketRoute } from "@playwright/test";

import { Frame as Frames } from "../web/src/place/sdk/client/protocol/frame.js";
import { want as directoryWants } from "../web/src/place/sdk/directory/entries.js";
import * as repoCodecs from "../web/src/place/sdk/repo/codec.js";
import { want as repoWants } from "../web/src/place/sdk/repo/entries.js";

// The SPA reads every view and makes every call over a Place's wire (docs/DESIGN.md §2.6), so
// a test that used to intercept `/api/*` requests controls the wire instead: it counts the
// sockets a Place opened, and can hold or delay what the Place sends to the page.

/**
 * A Place's socket URL, its entries in the slot order its frames name them, and, per view or
 * call a test can fail, how to turn its arguments into ones the Place refuses.
 */
export interface Place {
  url: RegExp;
  wants: readonly { identity: Uint8Array }[];
  unservable: Record<string, (args: Uint8Array) => Uint8Array>;
}

export const DIRECTORY_WIRE: Place = {
  url: /\/hirsel$/,
  wants: directoryWants,
  unservable: {},
};
/**
 * Arguments naming a media root no configuration declares, which the Repo refuses. The name
 * keeps its length so the arguments keep their size: the page and the Place both count the
 * bytes a call sends against the window, and a call that changed size would break that count.
 */
function unconfigured(entry: string, field: string) {
  // The SDK numbers an entry's arguments codec by its slot.
  const slot = repoWants.findIndex((_, at) => wantPath(repoWants, at) === entry);
  const codec = (repoCodecs as unknown as Record<string, ArgsCodec>)[`Args${slot}`];
  if (!codec) throw new Error(`no arguments codec for ${entry}`);
  return (args: Uint8Array) => {
    const value = codec.decode(args);
    const name = value[field] as string;
    return codec.encode({ ...value, [field]: "~".repeat(name.length) });
  };
}
type ArgsCodec = {
  encode(value: Record<string, unknown>): Uint8Array;
  decode(bytes: Uint8Array): Record<string, unknown>;
};

export const REPO_WIRE: Place = {
  url: /\/place\/[^/]+\/hirsel$/,
  wants: repoWants,
  unservable: {
    "media/list": unconfigured("media/list", "name"),
    "media/folder": unconfigured("media/folder", "media"),
    "media/rename": unconfigured("media/rename", "media"),
    "media/move": unconfigured("media/move", "media"),
    "media/delete": unconfigured("media/delete", "media"),
  },
};

/** The entry path in slot `slot` (`media/list` for `.../repo/media/list(...)`). */
function entryPath(place: Place, slot: number): string {
  return wantPath(place.wants, slot);
}
function wantPath(wants: Place["wants"], slot: number): string {
  const identity = wants[slot]?.identity;
  if (!identity) return "";
  const text = new TextDecoder().decode(identity);
  return text
    .slice(text.indexOf("/") + 1, text.indexOf("("))
    .replace(/^[^/]+\//, "");
}

type Frame = string | Buffer;

/** The SDK frame `frame` carries, when it decodes. */
function decoded(frame: Frame): ReturnType<typeof Frames.decode> | undefined {
  if (typeof frame === "string") return undefined;
  try {
    return Frames.decode(new Uint8Array(frame));
  } catch {
    return undefined;
  }
}

type Subscribe = Extract<
  ReturnType<typeof Frames.decode>,
  { tag: "Subscribe" }
>;
type Call = Extract<ReturnType<typeof Frames.decode>, { tag: "Call" }>;

export interface PlaceWire {
  /** Sockets the page opened to this Place since the route was installed. */
  readonly opened: number;
  /** Delays every frame the Place sends to the page by `ms` until set back to 0. */
  delay(ms: number): void;
  /** Queues frames the Place sends until the returned `release` runs (in order). */
  hold(): { release(): void };
  /** Closes the open sockets as a dropped connection would. */
  drop(): void;
  /**
   * Withholds the page's calls (or, given an entry path such as `media/list` or `entry/create`,
   * its subscriptions to that view or its calls to that entry) so what is asked now has not
   * reached the Place: `forward`
   * sends the withheld frames on. `fail` makes them fail, the withheld ones or, when none was
   * withheld yet, the next one. A failed frame reaches the Place with arguments it refuses;
   * a call whose entry has no such arguments is lost instead (the sockets drop), which fails it
   * only when the Place had granted it, since the SDK re-sends an ungranted call.
   */
  intercept(view?: string): { forward(): void; fail(): void };
}

/** Proxies a Place's wire through the test so it can be observed and slowed. */
export async function placeWire(page: Page, place: Place): Promise<PlaceWire> {
  let opened = 0;
  let delayMs = 0;
  let held: [WebSocketRoute, Frame][] | undefined;
  // What `intercept` withholds: a view's subscriptions, or calls when `view` is undefined.
  // `queued` names the sockets whose later calls and window frames wait behind a withheld
  // call: a window frame counts the call's bytes, and a socket never delivers it ahead of it.
  let withheld:
    | {
        view?: string;
        frames: [(frame: Frame) => void, Frame, boolean][];
        queued: Set<(frame: Frame) => void>;
      }
    | undefined;
  // What `fail` refuses next when nothing was withheld yet.
  let failing: { view?: string } | undefined;
  const sockets = new Set<WebSocketRoute>();
  let chain = Promise.resolve();
  const deliver = (socket: WebSocketRoute, frame: Frame) => {
    if (held) return void held.push([socket, frame]);
    const wait = delayMs;
    chain = chain.then(async () => {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      socket.send(frame);
    });
  };
  const dropAll = () => {
    for (const socket of sockets)
      void socket.close({ code: 1011, reason: "dropped" });
  };
  /** Whether `frame` asks what an intercept of `entry` covers: a call, or one to or on it. */
  const covers = (frame: Frame, entry: string | undefined) => {
    const read = decoded(frame);
    if (read?.tag === "Call") {
      const items = [...read.values[0], ...read.values[1]];
      return entry === undefined
        ? items.length > 0
        : items.some((item) => entryPath(place, item.slot) === entry);
    }
    return (
      entry !== undefined &&
      read?.tag === "Subscribe" &&
      entryPath(place, Number(read.values[1])) === entry
    );
  };
  /** Sends `frame` (one `covers` matched) with arguments the Place refuses. */
  const refuse = (send: (frame: Frame) => void, frame: Frame) => {
    const read = decoded(frame) as Subscribe | Call;
    if (read.tag === "Subscribe") {
      const [id, slot, args, opt] = read.values;
      const view = entryPath(place, slot);
      const spoil = place.unservable[view];
      if (!spoil) throw new Error(`no refused arguments are known for ${view}`);
      const refused = spoil(args);
      return send(
        Buffer.from(
          Frames.encode({ tag: "Subscribe", values: [id, slot, refused, opt] }),
        ),
      );
    }
    // Recovered calls are `CallItem`s and unrecovered ones `LocalItem`s; both name a slot.
    const [items, locals] = read.values;
    const spoiler = (slot: number) => place.unservable[entryPath(place, slot)];
    if (![...items, ...locals].every((item) => spoiler(item.slot)))
      return dropAll();
    const spoiled = <T extends { slot: number; arg: Uint8Array }>(item: T) => ({
      ...item,
      arg: spoiler(item.slot)!(item.arg),
    });
    send(
      Buffer.from(
        Frames.encode({
          tag: "Call",
          values: [items.map(spoiled), locals.map(spoiled)],
        }),
      ),
    );
  };
  await page.routeWebSocket(place.url, (socket) => {
    opened++;
    sockets.add(socket);
    const server = socket.connectToServer();
    const send = (frame: Frame) => server.send(frame);
    socket.onMessage((frame) => {
      if (failing && covers(frame, failing.view)) {
        failing = undefined;
        return refuse(send, frame);
      }
      if (withheld && covers(frame, withheld.view)) {
        if (decoded(frame)?.tag === "Call") withheld.queued.add(send);
        return void withheld.frames.push([send, frame, true]);
      }
      const tag = decoded(frame)?.tag;
      if (withheld?.queued.has(send) && (tag === "Call" || tag === "Window"))
        return void withheld.frames.push([send, frame, false]);
      send(frame);
    });
    server.onMessage((frame) => deliver(socket, frame));
    socket.onClose((code, reason) => {
      sockets.delete(socket);
      void server.close({ code, reason });
    });
    server.onClose((code, reason) => {
      sockets.delete(socket);
      void socket.close({ code, reason });
    });
  });
  return {
    get opened() {
      return opened;
    },
    delay(ms) {
      delayMs = ms;
    },
    hold() {
      held ??= [];
      return {
        release() {
          const frames = held ?? [];
          held = undefined;
          for (const [socket, frame] of frames) deliver(socket, frame);
        },
      };
    },
    drop: dropAll,
    intercept(view) {
      withheld ??= { view, frames: [], queued: new Set() };
      const release = () => {
        const frames = withheld?.frames ?? [];
        withheld = undefined;
        return frames;
      };
      return {
        forward() {
          for (const [send, frame] of release()) send(frame);
        },
        fail() {
          const frames = release();
          if (frames.length === 0) failing = { view };
          for (const [send, frame, covered] of frames)
            if (covered) refuse(send, frame);
            else send(frame);
        },
      };
    },
  };
}
