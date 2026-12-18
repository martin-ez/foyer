import { type ImageFileKind, imageFilePath } from "@foyer/shared";
import { fetch } from "expo/fetch";
import { backendUrl } from "../backend/backend";
import { readSessionToken } from "../session/session-token";
import type { FetchPictureFile } from "./picture-files";

/** Fetches a picture's file from the household's web address for it, with the iPad's session
 *  token. */
export const fetchPictureFile: FetchPictureFile = async (imageId: string, kind: ImageFileKind) => {
  const token = await readSessionToken();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(`${backendUrl}${imageFilePath(imageId, kind)}`, { headers });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Fetching a picture answered ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
};
