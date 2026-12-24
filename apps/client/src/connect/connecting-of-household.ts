import { createClient } from "@connectrpc/connect";
import { ConnectionService } from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { backendTransport } from "../backend";
import type { ConnectingCalls } from "./connecting";

const service = createClient(ConnectionService, backendTransport());

/** Asks the household about the code an app shows. */
export const connectingCalls: ConnectingCalls = {
  lookUp: async (code) => {
    const asking = await service.lookUpCode({ code });
    return { name: asking.name, code: asking.code };
  },
  approve: async (code, timeZone) => {
    await service.approveCode({ code, timeZone });
  },
  decline: async (code) => {
    await service.declineCode({ code });
  },
};
