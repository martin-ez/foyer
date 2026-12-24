import { deviceParameter, syncPath } from "@foyer/shared/documents";
import type { Socket, SocketEvents } from "./connection";

/** The address of the household's WebSocket at a backend, for the device with an id. */
export function socketAddress(backendUrl: string, deviceId: string): string {
  const address = new URL(syncPath, backendUrl);
  address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
  address.searchParams.set(deviceParameter, deviceId);
  return address.toString();
}

/** Tells `events` what happens on a WebSocket, with what isn't text as bytes. */
export function followSocket(socket: WebSocket, events: SocketEvents): Socket {
  socket.binaryType = "arraybuffer";
  socket.onopen = () => events.opened();
  socket.onmessage = ({ data }) => {
    events.received(typeof data === "string" ? data : new Uint8Array(data));
  };
  socket.onclose = ({ code }) => events.closed(code ?? 0);
  return { send: (data) => socket.send(data as BufferSource), close: () => socket.close() };
}
