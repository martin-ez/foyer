import { createConnectTransport } from "@connectrpc/connect-web";
import { deviceParameter, syncPath } from "@foyer/shared/documents";
import type { OpenSocket } from "./connection";
import type { UploadPicture } from "./sync";
import { uploadsOver } from "./upload";

/** Opens the web app's connection to the household. The browser sends the session's cookie with
 *  it. */
export const openBrowserSocket: OpenSocket = (deviceId, events) => {
  const address = new URL(syncPath, window.location.origin);
  address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
  address.searchParams.set(deviceParameter, deviceId);
  const socket = new WebSocket(address);
  socket.binaryType = "arraybuffer";
  socket.onopen = () => events.opened();
  socket.onmessage = ({ data }) => {
    events.received(typeof data === "string" ? data : new Uint8Array(data));
  };
  socket.onclose = ({ code }) => events.closed(code);
  return { send: (data) => socket.send(data as BufferSource), close: () => socket.close() };
};

/** Uploads a picture's files from the web app. */
export const uploadFromBrowser: UploadPicture = (files) => {
  const baseUrl = window.location.origin;
  return uploadsOver(createConnectTransport({ baseUrl, useBinaryFormat: true }))(files);
};
