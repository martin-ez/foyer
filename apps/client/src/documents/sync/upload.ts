import { Code, ConnectError, createClient, type Transport } from "@connectrpc/connect";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import type { UploadPicture } from "./sync";

/** Uploads pictures' files over `transport`. */
export function uploadsOver(transport: Transport): UploadPicture {
  const pictures = createClient(PictureService, transport);
  return async (files) => {
    try {
      await pictures.upload(files);
      return null;
    } catch (error) {
      const { code, rawMessage } = ConnectError.from(error);
      const isRefused = code === Code.ResourceExhausted || code === Code.InvalidArgument;
      if (isRefused) return { refused: rawMessage };
      throw error;
    }
  };
}
