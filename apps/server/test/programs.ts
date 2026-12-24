import { createClient, type Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { AuthService } from "@foyer/shared/gen/foyer/api/v1/auth_pb";
import { ConnectionService } from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { backendUrl, requestBackend } from "./backend";

/** Calls the backend as a program does, with a key or none. */
export function program(key?: string) {
  return createClient(AuthService, transportWith(key));
}

/** Calls the backend as the page that connects programs and Settings do, with a session's token or
 *  none. */
export function settings(token?: string) {
  return createClient(ConnectionService, transportWith(token));
}

function transportWith(secret: string | undefined) {
  const carry: Interceptor = (next) => (request) => {
    if (secret) request.header.set("Authorization", `Bearer ${secret}`);
    return next(request);
  };
  return createConnectTransport({
    baseUrl: backendUrl,
    interceptors: [carry],
    fetch: (input, init) => requestBackend(input.toString(), init),
  });
}
