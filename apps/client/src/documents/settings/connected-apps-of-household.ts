import { timestampMs } from "@bufbuild/protobuf/wkt";
import { createClient } from "@connectrpc/connect";
import {
  type Connection,
  ConnectionService,
} from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { backendTransport, backendUrl } from "../backend";
import { type ConnectedApp, ConnectedApps } from "./connected-apps";

const service = createClient(ConnectionService, backendTransport());

/** The command that puts Foyer's own on a computer, and the one that then connects it. */
export const installCommand = `npm install -g ${backendUrl()}/cli.tgz`;
export const connectCommand = "foyer auth login";

/** The apps that use Foyer as whoever is signed in on this device. */
export const connectedApps = new ConnectedApps({
  list: async () => (await service.listConnections({})).connections.map(appOf),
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
