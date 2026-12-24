import { backendTransport, backendUrl } from "../backend";
import { browserStorage } from "./browser-storage";
import type { OpenSocket } from "./connection";
import { followSocket, socketAddress } from "./socket";
import type { Storage } from "./storage";
import type { UploadPicture } from "./sync";
import { uploadsOver } from "./upload";

/** What this browser keeps for a member between launches. */
export function deviceStorage(memberId: string): Storage {
  return browserStorage(memberId);
}

/** Opens the web app's connection to the household. The browser sends the session's cookie with
 *  it. */
export const openSocket: OpenSocket = (deviceId, events) =>
  followSocket(new WebSocket(socketAddress(backendUrl(), deviceId)), events);

/** Uploads a picture's files from the web app. */
export const uploadPicture: UploadPicture = (files) =>
  uploadsOver(backendTransport({ binary: true }))(files);
