import { type ImageFileKind, imageFilePath } from "@foyer/shared";
import type { ImageURISource } from "react-native";
import { backendUrl } from "../backend/backend";
import { useHousehold } from "../shell/household";
import { dataUriOf } from "./picture-bytes";

/** Where a file of a picture shows from on the web: the files the browser holds of a picture stuck
 *  here, or else the household's address for it, which the browser fetches with the session's
 *  cookie and keeps. */
export function usePictureSource(imageId: string, kind: ImageFileKind): ImageURISource | null {
  const held = useHousehold().state.picturesHere.get(imageId);
  if (held) return { uri: dataUriOf(held[kind]) };
  return { uri: `${backendUrl}${imageFilePath(imageId, kind)}` };
}
