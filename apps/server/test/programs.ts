import type { DescService } from "@bufbuild/protobuf";
import {
  type Client,
  type Code,
  ConnectError,
  createClient,
  type Interceptor,
} from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { AuthService } from "@foyer/shared/gen/foyer/api/v1/auth_pb";
import { ConnectionService } from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { backendUrl, requestBackend } from "./backend";
import type { SignedIn } from "./open-app";

/** Calls the backend as a program does, with a key or none. */
export function program(key?: string) {
  return createClient(AuthService, transportWith(key));
}

/** Calls the backend as the page that connects programs and Settings do, with a session's token or
 *  none. */
export function settings(token?: string) {
  return createClient(ConnectionService, transportWith(token));
}

/** Calls a service as a program connected for a member from Madrid does. */
export async function programOf<Service extends DescService>(
  { token }: SignedIn,
  service: Service,
): Promise<Client<Service>> {
  const { key } = await settings(token).makeKey({ name: "Laptop", timeZone: "Europe/Madrid" });
  return createClient(service, transportWith(key));
}

/** Calls a service without a key. */
export function programWithoutKey<Service extends DescService>(service: Service): Client<Service> {
  return createClient(service, transportWith(undefined));
}

/** Why a call fails, or null when it doesn't. */
export async function refusalOf(
  call: Promise<unknown>,
): Promise<{ code: Code; message: string } | null> {
  try {
    await call;
    return null;
  } catch (error) {
    const { code, rawMessage } = ConnectError.from(error);
    return { code, message: rawMessage };
  }
}

/** How a program or a page reaches the backend, with a key, a session's token, or neither. */
export function transportWith(secret: string | undefined) {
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
