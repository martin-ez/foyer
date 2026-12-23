import { base64Encode } from "@bufbuild/protobuf/wire";
import type { Photos } from "./photos";

/** The pictures of an iPad, which shows those it holds but doesn't add any yet. */
export const devicePhotos: Photos = {
  pick: async () => [],
  prepare: async () => null,
  show: (file) => `data:image/jpeg;base64,${base64Encode(file)}`,
  hide: () => {},
};
