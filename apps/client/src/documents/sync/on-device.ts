import { deleteDatabaseAsync, openDatabaseAsync } from "expo-sqlite";
import { keptAs } from "../../session/kept-as";
import { readSessionToken } from "../../session/session-token";
import { backendTransport, backendUrl } from "../backend";
import type { OpenSocket, Socket } from "./connection";
import { followSocket, socketAddress } from "./socket";
import { sqliteStorage } from "./sqlite-storage";
import type { Storage } from "./storage";
import type { UploadPicture } from "./sync";
import { uploadsOver } from "./upload";

type SocketWithHeaders = new (
  address: string,
  protocols: null,
  options: { headers: Record<string, string> },
) => WebSocket;

/** What the iPad keeps for a member between launches, in a SQLite database of their own. */
export function deviceStorage(memberId: string): Storage {
  const name = keptAs(`foyer-documents-${memberId}.db`);
  return sqliteStorage({
    name,
    open: () => openDatabaseAsync(name),
    remove: () => deleteDatabaseAsync(name),
  });
}

/** Opens the iPad app's connection to the household, with the session's token. */
export const openSocket: OpenSocket = (deviceId, events) => {
  const address = socketAddress(backendUrl(), deviceId);
  let socket: Socket | null = null;
  let isClosed = false;
  readSessionToken().then(
    (token) => {
      if (isClosed) return;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opened = new (WebSocket as unknown as SocketWithHeaders)(address, null, { headers });
      socket = followSocket(opened, events);
    },
    () => events.closed(0),
  );
  return {
    send: (data) => socket?.send(data),
    close: () => {
      isClosed = true;
      socket?.close();
    },
  };
};

/** Uploads a picture's files from the iPad app. */
export const uploadPicture: UploadPicture = (files) =>
  uploadsOver(backendTransport({ binary: true }))(files);
