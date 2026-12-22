import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { deviceParameter, syncPath } from "@foyer/shared/documents";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import type { OpenSocket } from "./connection";
import type { UploadPicture } from "./sync";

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
export const uploadFromBrowser: UploadPicture = async (files) => {
  const baseUrl = window.location.origin;
  const transport = createConnectTransport({ baseUrl, useBinaryFormat: true });
  await createClient(PictureService, transport).upload(files);
  return true;
};
