import { Code, ConnectError, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { ImageService } from "@foyer/shared/gen/foyer/image/v1/image_pb";
import { backendUrl } from "../backend/backend";
import { sendingSessionToken } from "../session/session";
import { readSessionToken } from "../session/session-token";
import type { Upload } from "./household-sync";
import { pictureFetch } from "./picture-fetch";

const imageClient = createClient(
  ImageService,
  createConnectTransport({
    baseUrl: backendUrl,
    useBinaryFormat: true,
    fetch: pictureFetch,
    interceptors: [sendingSessionToken(readSessionToken)],
  }),
);

/** How long sending a picture's files may take before it's tried again. */
const uploadTimeout = 120_000;

/** Sends a picture's files to the household, in binary: refused when the household won't keep them,
 *  and not sent when it can't be reached, to try again. */
export const uploadPicture: Upload = async ({ imageId, pageId, picture, thumbnail }) => {
  try {
    await imageClient.upload({ imageId, pageId, picture, thumbnail }, { timeoutMs: uploadTimeout });
    return "sent";
  } catch (error) {
    const { code, rawMessage } = ConnectError.from(error);
    const refused = code === Code.InvalidArgument || code === Code.ResourceExhausted;
    return refused ? { refused: rawMessage } : "not-sent";
  }
};
