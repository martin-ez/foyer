import type { Transport } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { ConnectingApp } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";

/** Which app this is, for Google to return to it. */
export const thisApp = ConnectingApp.WEB;

/** Where the backend answers, which is where the web app comes from. */
export function backendUrl(): string {
  return window.location.origin;
}

/** Calls the backend as whoever is signed in, whose cookie the browser sends. With `binary`, it
 *  sends files as they are. */
export function backendTransport({ binary = false } = {}): Transport {
  return createConnectTransport({ baseUrl: backendUrl(), useBinaryFormat: binary });
}
