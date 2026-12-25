import type { PictureValue } from "@foyer/shared";
import { pictureLimits } from "@foyer/shared";
import { useCallback, useEffect, useState } from "react";
import { PixelRatio, StyleSheet, View } from "react-native";
import { useDesign } from "../design/design";
import { Picture } from "../design/picture";
import { whenStill } from "../design/stillness";
import { useStore } from "../frame/store";
import { useHousehold, useRead } from "../household/household-context";
import { useEditor } from "../writing/editor-context";
import { PictureOnScreen } from "./picture-on-screen";

/** A picture as large as the view around it, which shows `width` points of it across. Its thumbnail
 *  shows at once, and the picture itself once nothing moves, where the thumbnail isn't sharp. With
 *  `ahead`, both load before they're on the screen. */
export function Photo({
  picture,
  width,
  ahead = false,
}: {
  picture: PictureValue;
  width: number;
  ahead?: boolean;
}) {
  const { pictureId } = picture;
  const { pictures } = useEditor();
  const household = useHousehold();
  const { colours } = useDesign();
  const isUnsent = useRead(household.pictures, (all) => all.has(pictureId));
  useRead(pictures.added, (all) => all.get(pictureId) ?? null);
  const [isStill, setStill] = useState(false);
  useEffect(() => whenStill(() => setStill(true)), []);
  const addresses = pictures.addressesOf(pictureId);
  const share = Math.min(1, pictureLimits.thumbnail.side / Math.max(picture.width, picture.height));
  const needsMore = width * PixelRatio.get() > picture.width * share;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colours.card }]}>
      {isUnsent ? null : <NoPhotoYet />}
      {addresses ? (
        <File key={addresses.thumbnail} address={addresses.thumbnail} ahead={ahead} />
      ) : null}
      {addresses && isStill && needsMore ? (
        <File key={addresses.picture} address={addresses.picture} ahead={ahead} />
      ) : null}
    </View>
  );
}

/** The mark in the middle of a photo's place while there's no photo to show there. */
export function NoPhotoYet() {
  return (
    <View style={styles.instead}>
      <Picture icon="picture" size={28} tone="faint" />
    </View>
  );
}

function File({ address, ahead }: { address: string; ahead: boolean }) {
  const { dark } = useDesign();
  const isOnline = useStore(useHousehold().connection.online);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  useEffect(() => {
    if (isOnline) setFailed(false);
  }, [isOnline]);
  if (failed) return null;
  return <PictureOnScreen address={address} ahead={ahead} dimmed={dark} onFailed={fail} />;
}

const styles = StyleSheet.create({
  instead: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
});
