import { timestampMs } from "@bufbuild/protobuf/wkt";
import { createClient } from "@connectrpc/connect";
import {
  type Connection,
  ConnectionService,
} from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { backendTransport, backendUrl } from "../backend";
import { afterMoves } from "../design/stillness";
import { AppHistories } from "./app-history";
import { type ConnectedApp, ConnectedApps } from "./connected-apps";

const service = createClient(ConnectionService, backendTransport());

/** The command that puts Foyer's own on a computer, and the one that then connects it. */
export const installCommand = `npm install -g ${backendUrl()}/cli.tgz`;
export const connectCommand = "foyer auth login";

/** Where AI apps reach Foyer's tools, to add to them as an MCP server or a connector. */
export const connectorAddress = `${backendUrl()}/mcp`;

/** The apps that use Foyer as whoever is signed in on this device. */
export const connectedApps = new ConnectedApps({
  list: async () => {
    const { connections } = await service.listConnections({});
    await movesEnd();
    return connections.map(appOf);
  },
  make: async (name, timeZone) => {
    const { key, connection } = await service.makeKey({ name, timeZone });
    if (!connection) throw new Error("The key came without its connection.");
    return { key, app: appOf(connection) };
  },
  remove: async (id) => {
    await service.removeConnection({ id });
  },
  restore: async (id) => {
    await service.restoreConnection({ id });
  },
});

/** What each of those apps did in the last 30 days. */
export const appHistories = new AppHistories({
  list: async (connectionId) => {
    const { actions } = await service.listActions({ connectionId });
    await movesEnd();
    return actions.map(({ id, at, what, undone }) => {
      return { id, at: at ? timestampMs(at) : 0, what, undone };
    });
  },
  undo: async (connectionId, actionId) => {
    const { stays, onlyForNow } = await service.undoAction({ connectionId, actionId });
    return stays === "" ? null : { words: stays, onlyForNow };
  },
});

function movesEnd(): Promise<void> {
  return new Promise((resolve) => afterMoves(resolve));
}

function appOf({ id, name, ...at }: Connection): ConnectedApp {
  return {
    id,
    name,
    connectedAt: at.connectedAt ? timestampMs(at.connectedAt) : 0,
    lastUsedAt: at.lastUsedAt ? timestampMs(at.lastUsedAt) : null,
    removedAt: at.removedAt ? timestampMs(at.removedAt) : null,
    goneAt: at.erasedAt ? timestampMs(at.erasedAt) : null,
  };
}
