import { exports } from "cloudflare:workers";
import { create } from "@bufbuild/protobuf";
import { createConnectTransport } from "@connectrpc/connect-web";
import { deviceParameter, newId, syncPath } from "@foyer/shared";
import { ChangeSchema } from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { expect, vi } from "vitest";
import type { OpenSocket, SocketEvents } from "../../client/src/sync/connection";
import type { RefusedChange } from "../../client/src/sync/outbox";
import { memoryStorage, type Storage } from "../../client/src/sync/storage";
import { type PictureFiles, Sync, type SyncState } from "../../client/src/sync/sync";
import { uploadsOver } from "../../client/src/sync/upload";
import type { Writing } from "../../client/src/sync/writing";
import type { Account } from "../src/sign-ins";
import { type ChangeInit, change, theStore } from "./device";

const backend = "https://foyer.test";

/** Someone signed in, with the token of their session. */
export type SignedIn = { memberId: string; token: string };

/** Signs a member in without Google. The email must be on the tests' allowlist. */
export async function signIn(email: string): Promise<SignedIn> {
  const member = await theStore().joinWithoutGoogle(email);
  if (!member || member === "on-hold") throw notLetIn(email);
  return { memberId: member.id, token: await theStore().startSession(member.id) };
}

/** Lets a Google account in, and gives its member's id. Its email must be on the tests'
 *  allowlist. */
export async function letIn(account: Account, languages?: string): Promise<string> {
  const member = await theStore().joinWith(account, languages);
  if (!member || member === "on-hold") throw notLetIn(account.email);
  return member.id;
}

function notLetIn(email: string): Error {
  return new Error(`${email} isn't on the tests' allowlist`);
}

/** Makes a request to the backend with a session's token, or with none. */
export function request(
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return exports.default.fetch(
    new Request(`${backend}${path}`, { ...init, headers, redirect: "manual" }),
  );
}

const opened: OpenApp[] = [];

/** Closes every app the test opened. */
export async function closeApps(): Promise<void> {
  for (const app of opened.splice(0)) await app.close();
}

/** The app open on a device: its real sync, with the backend at the other end of a network the
 *  test can cut, and a disk that outlives it. */
export class OpenApp {
  readonly sync: Sync;
  readonly refused: RefusedChange[] = [];
  /** Why the household didn't take pictures. */
  readonly refusedPictures: string[] = [];
  /** What the app was told is gone, by its id, with who deleted it. */
  readonly gone: [id: string, deletedBy: string][] = [];
  /** Whether the app's person was told that nobody is signed in any more. */
  ended = false;
  /** Whether uploading a picture fails for now, though the network is there. */
  failUploads = false;
  #connected: boolean;
  #hears = true;
  readonly #token: string;
  readonly #sockets = new Set<{ cut(): void }>();

  private constructor(member: SignedIn, disk: Storage, connected: boolean) {
    this.#token = member.token;
    this.#connected = connected;
    this.sync = new Sync({
      memberId: member.memberId,
      storage: disk,
      openSocket: this.#openSocket,
      uploadPicture: (files) => this.#upload(files),
      onRefused: (refused) => this.refused.push(refused),
      onPictureRefused: (why) => this.refusedPictures.push(why),
      onGone: (...gone) => this.gone.push(gone),
      onEnded: () => {
        this.ended = true;
      },
    });
  }

  /** Opens the app on a device with a disk, a new one unless given, and waits until it's caught up,
   *  or without a network, until it shows what the disk holds. */
  static async open(
    member: SignedIn,
    { disk = memoryStorage(), connected = true }: { disk?: Storage; connected?: boolean } = {},
  ): Promise<OpenApp> {
    const app = new OpenApp(member, disk, connected);
    opened.push(app);
    await app.sync.start();
    if (connected) await app.shows(({ rows }) => expect(rows.item.size).toBeGreaterThan(0));
    return app;
  }

  /** What the app shows. */
  get state(): SyncState {
    return this.sync.state;
  }

  /** Does one thing in the app, which takes these changes. False when it needs a connection. */
  make(...changes: ChangeInit[]): boolean {
    return this.sync.make(
      ...changes.map((value) => create(ChangeSchema, { change: value }).change),
    );
  }

  /** Adds a line for a picture, with its files. */
  makePicture(files: PictureFiles, line: ChangeInit): void {
    this.sync.makePicture(files, create(ChangeSchema, { change: line }).change);
  }

  /** Makes a space, and gives its id. */
  makeSpace(name: string, shared = true): string {
    const spaceId = newId();
    this.make(change("spaceCreate", { spaceId, name, colour: "moss" }));
    if (shared) this.make(change("spaceSetShared", { spaceId, shared }));
    return spaceId;
  }

  /** Starts writing in a line or a title. */
  write(id: string): Writing {
    const writing = this.sync.write(id);
    if (!writing) throw new Error("Nobody can write there now.");
    return writing;
  }

  /** Waits until what the app shows passes a check. */
  shows(check: (state: SyncState) => void): Promise<void> {
    return vi.waitFor(() => check(this.state), { timeout: 5_000, interval: 5 });
  }

  /** Waits until everything done in the app is in the household. */
  sent(): Promise<void> {
    return this.shows(({ waiting, connection }) => {
      expect(connection).toBe("open");
      expect(waiting.count).toBe(0);
    });
  }

  /** Drops everything the household sends from now on, while what the app sends still gets there. */
  loseAnswers(): void {
    this.#hears = false;
  }

  /** Cuts the network. */
  goOffline(): void {
    this.#connected = false;
    for (const socket of [...this.#sockets]) socket.cut();
    expect(this.state.connection).toBe("lost");
  }

  /** Brings the network back, and connects. */
  goOnline(): void {
    this.#connected = true;
    this.sync.tryNow();
  }

  /** Closes the app, which leaves what its disk holds. */
  async close(): Promise<void> {
    await this.sync.stop();
    for (const socket of [...this.#sockets]) socket.cut();
  }

  /** The words of the lines and titles in a document, in order. */
  words(parentId: string): string[] {
    const { item, line } = this.state.rows;
    return [
      ...[...item.values()].map((row) => ({ ...row, words: row.title })),
      ...[...line.values()].map((row) => ({ ...row, words: row.text })),
    ]
      .filter((row) => row.parentId === parentId && row.position !== "")
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
      .map(({ words }) => words);
  }

  readonly #openSocket: OpenSocket = (deviceId, events: SocketEvents) => {
    let socket: WebSocket | null = null;
    let over = false;
    const finish = (code: number) => {
      if (over) return;
      over = true;
      this.#sockets.delete(cable);
      events.closed(code);
    };
    const cable = {
      cut: () => {
        socket?.close();
        finish(1006);
      },
    };
    this.#sockets.add(cable);
    const connect = async () => {
      const path = `${syncPath}?${deviceParameter}=${deviceId}`;
      if (!this.#connected) return finish(1006);
      const answer = await request(path, this.#token, { headers: { Upgrade: "websocket" } });
      socket = answer.webSocket;
      if (!socket || over) return finish(1006);
      socket.binaryType = "arraybuffer";
      socket.accept();
      socket.addEventListener("message", ({ data }) => {
        if (!over && this.#hears)
          events.received(typeof data === "string" ? data : new Uint8Array(data));
      });
      socket.addEventListener("close", ({ code }) => finish(code));
      events.opened();
    };
    queueMicrotask(connect);
    return {
      send: (data) => socket?.send(data),
      close: () => {
        over = true;
        this.#sockets.delete(cable);
        socket?.close();
      },
    };
  };

  async #upload(files: PictureFiles) {
    if (!this.#connected || this.failUploads) throw new Error("The household can't be reached.");
    const transport = createConnectTransport({
      baseUrl: backend,
      useBinaryFormat: true,
      fetch: (input, init) => request(new URL(input.toString()).pathname, this.#token, init),
    });
    return uploadsOver(transport)(files);
  }
}
