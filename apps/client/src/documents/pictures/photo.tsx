import type { PictureValue } from "@foyer/shared/documents";
import { pictureLimits } from "@foyer/shared/documents";
import { type CSSProperties, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDesign } from "../design/design";
import { Picture } from "../design/picture";
import { whenStill } from "../design/stillness";
import { useStore } from "../frame/store";
import { useHousehold, useRead } from "../household/household-context";
import { useEditor } from "../writing/editor-context";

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
  const needsMore = width * devicePixelRatio > picture.width * share;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colours.card }]}>
      <View style={styles.instead}>
        {isUnsent ? null : <Picture icon="picture" size={28} tone="faint" />}
      </View>
      {addresses ? (
        <File key={addresses.thumbnail} address={addresses.thumbnail} ahead={ahead} />
      ) : null}
      {addresses && isStill && needsMore ? (
        <File key={addresses.picture} address={addresses.picture} ahead={ahead} />
      ) : null}
    </View>
  );
}

function File({ address, ahead }: { address: string; ahead: boolean }) {
  const { dark } = useDesign();
  const isOnline = useStore(useHousehold().connection.online);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (isOnline) setFailed(false);
  }, [isOnline]);
  if (failed) return null;
  return (
    <img
      src={address}
      alt=""
      draggable={false}
      decoding="async"
      loading={ahead ? "eager" : "lazy"}
      onError={() => setFailed(true)}
      style={dark ? { ...fills, ...dimmed } : fills}
    />
  );
}

const fills: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  objectFit: "cover",
};

const dimmed: CSSProperties = { filter: "brightness(.9)" };

const styles = StyleSheet.create({
  instead: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
});
