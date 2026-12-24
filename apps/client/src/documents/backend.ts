import type { Transport } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { ConnectingApp } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { fetch } from "expo/fetch";
import { sendingSessionToken } from "../session/session";
import { readSessionToken } from "../session/session-token";

/** Which app this is, for Google to return to it. */
export const thisApp = ConnectingApp.IPAD;

/** Where the backend answers: `EXPO_PUBLIC_BACKEND_URL` when it's set, and otherwise the one that
 *  runs on this computer. */
export function backendUrl(): string {
  return process.env.EXPO_PUBLIC_BACKEND_URL || "http://localhost:8787";
}

/** Calls the backend as whoever is signed in, with their session's token. With `binary`, it sends
 *  files as they are, which React Native's own requests can't. */
export function backendTransport({ binary = false } = {}): Transport {
  return createConnectTransport({
    baseUrl: backendUrl(),
    useBinaryFormat: binary,
    interceptors: [sendingSessionToken(readSessionToken)],
    ...(binary ? { fetch: fetch as unknown as typeof globalThis.fetch } : {}),
  });
}
