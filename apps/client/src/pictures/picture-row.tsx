import type { PictureValue } from "@foyer/shared";
import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { clipped, onlySpoken } from "../design/views";
import { Words } from "../design/words";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { useStore } from "../frame/store";
import { useHousehold, useRead } from "../household/household-context";
import type { Writer } from "../sync/sync";
import type { At } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import { LineWords, useLineWords } from "../writing/line-words";
import type { Paper } from "../writing/paper";
import { useRowParts } from "../writing/row-pieces";
import { RowPlace } from "../writing/row-place";
import { NoPhotoYet, Photo } from "./photo";

/** A picture on a line of its own, whole, with what it shows under it when someone wrote that. A
 *  tap opens it large. */
export function PictureRow({
  at,
  picture,
  text,
  writer,
}: {
  at: At;
  picture: PictureValue;
  text: string;
  writer: Writer | null;
}) {
  const { pictures } = useEditor();
  const styles = useStyles();
  const parts = useRowParts(at.id);
  const now = useLineWords(at, text, writer, parts);
  const { on, words, canWrite } = now;
  const shape = picture.width / picture.height;
  const width = useDesign().sizes.picture * shape;
  const open = () => pictures.open(at);
  return (
    <RowPlace at={at} parts={parts} writer={writer}>
      <View style={styles.row}>
        <PictureFrame shape={shape}>
          <Photo picture={picture} width={width} />
          <Pressable
            ref={parts.opens}
            role="button"
            aria-label={words === "" ? "Open the picture" : `Open the picture “${words}”`}
            onPress={open}
            style={[StyleSheet.absoluteFill, styles.opens]}
          />
          <SendState pictureId={picture.pictureId} />
        </PictureFrame>
        {on || words !== "" ? (
          <View {...now.startsWhereTapped} style={[styles.caption, canWrite && styles.writable]}>
            <LineWords
              at={at}
              now={now}
              parts={parts}
              kind="caption"
              hint={on ? "Say what it is, if you like" : ""}
              label="Caption"
            />
          </View>
        ) : null}
      </View>
    </RowPlace>
  );
}

const shapeOfMost = 4 / 3;

/** Where a photo will be that takes long to come, as large as most photos are. */
export const ComingPhoto = memo(function ComingPhoto({
  paper,
  id,
  parentId,
}: {
  paper: Paper;
  id: string;
  parentId: string;
}) {
  const { pictures } = useEditor();
  const styles = useStyles();
  const parts = useRowParts(id);
  return (
    <RowPlace at={{ paper, id, parentId, isTitle: false }} parts={parts} writer={null}>
      <View style={styles.row}>
        <PictureFrame shape={shapeOfMost}>
          <View style={[StyleSheet.absoluteFill, styles.unfilled]} />
          <NoPhotoYet />
          <View style={[styles.state, styles.passes]}>
            <Words kind="onPicture">{pictures.comingWords}</Words>
          </View>
        </PictureFrame>
      </View>
    </RowPlace>
  );
});

/** Has screen readers say that photos are on their way once a page shows where they'll be. */
export function ComingSaid({ isComing }: { isComing: boolean }) {
  const { pictures } = useEditor();
  const words = isComing ? pictures.comingWords : null;
  const said = useSaidAsItChanges(words);
  return (
    <View {...said} style={onlySpoken}>
      {words ? <Words kind="onPicture">{words}</Words> : null}
    </View>
  );
}

function PictureFrame({ shape, children }: { shape: number; children: ReactNode }) {
  const { sizes } = useDesign();
  const styles = useStyles();
  const width = sizes.picture * shape;
  return <View style={[styles.picture, clipped, { width, aspectRatio: shape }]}>{children}</View>;
}

function SendState({ pictureId }: { pictureId: string }) {
  const household = useHousehold();
  const styles = useStyles();
  const state = useRead(household.pictures, (all) => all.get(pictureId) ?? null);
  const isOnline = useStore(household.connection.online);
  if (state === null) return null;
  if (state === "failed" && isOnline) {
    return (
      <Pressable
        role="button"
        onPress={() => household.tryPictureAgain(pictureId)}
        style={styles.state}
      >
        <Words kind="onPicture">Couldn’t send. Try again</Words>
      </Pressable>
    );
  }
  const isSending = isOnline && state !== "waiting";
  return (
    <View role="status" style={[styles.state, styles.passes]}>
      <Words kind="onPicture">{isSending ? "Sending…" : "Waiting to send"}</Words>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  row: { paddingVertical: grow(8), paddingHorizontal: spacing.page },
  picture: {
    maxWidth: "100%",
    borderRadius: radii.picture,
    boxShadow: `0 0 0 ${lines.hair}px ${colours.pictureEdge}`,
  },
  opens: { borderRadius: radii.picture, cursor: "zoom-in" } as object,
  state: {
    position: "absolute",
    left: spacing.beside,
    bottom: spacing.beside,
    paddingVertical: grow(4),
    paddingHorizontal: grow(11),
    borderRadius: grow(13),
    backgroundColor: colours.card,
  },
  passes: { pointerEvents: "none" },
  unfilled: { backgroundColor: colours.groove },
  caption: { marginTop: spacing.close, maxWidth: sizes.caption },
  writable: { cursor: "text" } as object,
}));
