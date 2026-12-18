import { imageOnSticker } from "@foyer/shared";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { useLayoutEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { clipped, text } from "../design/styles";
import { colours, lines, paces, radii, sizes } from "../design/tokens";
import { usePictureSource } from "./picture-source";

const picture = sizes.sticker.picture;

/** What a picture's sticker shows: its photo, cut to the sticker's shape, and under it its caption,
 *  or while it's `waiting` to be sent, that it is. One that `lands`, just stuck, settles into
 *  place. */
export function PictureFace({
  sticker,
  waiting,
  lands = false,
}: {
  sticker: Sticker;
  waiting: boolean;
  lands?: boolean;
}) {
  const source = usePictureSource(sticker.imageId, "thumbnail");
  const reduce = useReduceMotion();
  const [landing] = useState(() => new Motion(lands ? 0 : 1));
  useLayoutEffect(() => {
    if (lands) landing.to(1, paces.settle);
  }, [landing, lands]);
  const photo = imageOnSticker({ width: sticker.imageWidth, height: sticker.imageHeight });
  const line = waiting || sticker.caption !== "";
  return (
    <MovedView
      motion={landing}
      look={reduce ? fades : landed}
      style={[styles.face, { paddingBottom: line ? picture.foot : picture.inset }]}
    >
      <View style={[styles.photo, photo, waiting ? styles.waitingPhoto : null]}>
        {source ? <Image source={source} style={styles.fill} resizeMode="cover" /> : null}
        <View style={styles.edge} />
      </View>
      {waiting ? (
        <View style={styles.line}>
          <View style={styles.ring} />
          <Text style={text.waiting} numberOfLines={1}>
            Waiting to send
          </Text>
        </View>
      ) : line ? (
        <View style={styles.line}>
          <Text style={[text.caption, styles.words]} numberOfLines={1}>
            {sticker.caption}
          </Text>
        </View>
      ) : null}
    </MovedView>
  );
}

const fades: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };

const landed: MovedLook = { ...fades, scale: { at: [0, 1], is: [1.04, 1] } };

const styles = StyleSheet.create({
  face: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    paddingTop: picture.inset,
    paddingHorizontal: picture.inset,
    gap: picture.gap,
    pointerEvents: "none",
  },
  photo: { backgroundColor: colours.shade, ...clipped },
  waitingPhoto: { opacity: picture.waiting },
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  edge: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderWidth: lines.hairline,
    borderColor: colours.photoEdge,
  },
  line: {
    height: picture.line,
    flexDirection: "row",
    alignItems: "center",
    gap: picture.ringGap,
  },
  ring: {
    width: picture.ring,
    height: picture.ring,
    borderRadius: radii.round,
    borderWidth: lines.hairline,
    borderStyle: "dashed",
    borderColor: colours.faint,
  },
  words: { flex: 1, minWidth: 0 },
});
