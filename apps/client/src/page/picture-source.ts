import type { ImageFileKind } from "@foyer/shared";
import { useEffect, useState } from "react";
import type { ImageURISource } from "react-native";
import { useHousehold } from "../shell/household";
import { pictureFilesOf } from "../sync/device-storage";
import { dataUriOf } from "./picture-bytes";

const shown = new Map<string, string>();
const shownAtMost = 48;

function remember(key: string, uri: string): void {
  shown.delete(key);
  shown.set(key, uri);
  for (const old of shown.keys()) {
    if (shown.size <= shownAtMost) break;
    shown.delete(old);
  }
}

/** Where a file of a picture shows from on the iPad: the files it holds of a picture stuck here,
 *  or else those it keeps, or else fetched from the household; null until read, or when it can't
 *  be, as offline without it. */
export function usePictureSource(imageId: string, kind: ImageFileKind): ImageURISource | null {
  const { member, state } = useHousehold();
  const held = state.picturesHere.get(imageId);
  const key = `${imageId} ${kind}`;
  const [read, setRead] = useState<{ key: string; uri: string } | null>(null);
  const online = state.status === "up-to-date" || state.status === "frozen";
  // biome-ignore lint/correctness/useExhaustiveDependencies: coming online reads what offline couldn't.
  useEffect(() => {
    if (held || shown.has(key)) return;
    let current = true;
    pictureFilesOf(member.id)
      .read(imageId, kind)
      .then((file) => {
        if (!file || !current) return;
        const uri = dataUriOf(file);
        remember(key, uri);
        setRead({ key, uri });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [held, key, member.id, imageId, kind, online]);
  if (held) return { uri: dataUriOf(held[kind]) };
  const uri = shown.get(key) ?? (read?.key === key ? read.uri : undefined);
  return uri ? { uri } : null;
}
