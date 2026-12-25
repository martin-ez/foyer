import type { PictureValue } from "@foyer/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { useFocusWhile } from "../design/focus";
import { Grain, grain } from "../design/grain";
import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { elementOf, MovedView } from "../design/moved-view";
import { useTopColour } from "../design/page-look";
import { Picture } from "../design/picture";
import { paces } from "../design/tokens";
import { clipped, inertWhen, saidAsPicture } from "../design/views";
import { Words } from "../design/words";
import { coveredWhole } from "../frame/covered";
import type { PageKey } from "../frame/key";
import { useOpenThing } from "../frame/open-things";
import { followKeys } from "../frame/page-keys";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { useStore } from "../frame/store";
import { useView } from "../household/household-context";
import { spaceName } from "../household/item-facts";
import type { At } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import { useNamesIn } from "../writing/line-words";
import { piecesOf } from "../writing/words";
import { WrittenWords } from "../writing/written-words";
import { followFingers } from "./handling";
import { Photo } from "./photo";
import { pictureOf } from "./picture-of";
import { fitted, mostOf, type Size } from "./zoom";

const growing = { scale: track(0.96, 1), opacity: track(0, 1) };
const pulled = { translateY: { at: [0, 10_000], is: [0, 10_000] } };

/** The picture someone opened, large over the whole screen, with the others of its document a swipe
 *  away. */
export function OpenedPictures() {
  const { pictures } = useEditor();
  const opened = useStore(pictures.opened);
  const [drawn, setDrawn] = useState(opened);
  if (opened && opened !== drawn) setDrawn(opened);
  const isOpen = opened !== null;
  const { colours } = useDesign();
  useTopColour(isOpen ? colours.desk : null);
  useOpenThing("layer", isOpen, () => pictures.close());
  useLayoutEffect(() => {
    coveredWhole.set(isOpen);
    return () => coveredWhole.set(false);
  }, [isOpen]);
  return drawn ? <Opened at={drawn} leaving={!isOpen} left={() => setDrawn(null)} /> : null;
}

type Shown = { id: string; picture: PictureValue; text: string };

function Opened({ at, leaving, left }: { at: At; leaving: boolean; left: () => void }) {
  const { pictures } = useEditor();
  const styles = useStyles();
  const dialog = useRef<HostInstance>(null);
  useFocusWhile(dialog, !leaving);
  const found = useView((view) => {
    const item = view.item(at.parentId);
    if (!item || !view.rows.line.has(at.id)) return null;
    const name = item.space ? spaceName(view, item.id) : item.title;
    const all = view.rowsIn(item.id).flatMap((row): Shown[] => {
      const picture = row.is === "line" ? pictureOf(row.line) : null;
      return row.is === "line" && picture ? [{ id: row.id, picture, text: row.line.text }] : [];
    });
    return { name: name || "No name", all };
  });
  const last = useRef(found);
  if (!leaving) last.current = found ?? last.current;
  const { name, all } = last.current ?? { name: "", all: [] };
  const index = all.findIndex(({ id }) => id === at.id);
  const counted = all.length > 1 ? `${index + 1} of ${all.length}` : null;
  const said = useSaidAsItChanges(counted);
  const shown = all[index];
  if (!shown) return null;
  return (
    <Entering
      look={growing}
      pace={paces.picture}
      leaving={leaving}
      left={left}
      style={StyleSheet.absoluteFill}
    >
      <View
        ref={dialog}
        role="dialog"
        aria-modal
        aria-label="Picture"
        tabIndex={-1}
        style={[styles.desk, grain, clipped]}
      >
        <Grain />
        <View style={styles.top}>
          <Words kind="button" numberOfLines={1} style={styles.name}>
            {name}
          </Words>
          {counted ? (
            <Words kind="facts" {...said}>
              {counted}
            </Words>
          ) : null}
          <PictureButton label="Delete the picture" onPress={() => pictures.delete()}>
            <Picture icon="delete" size={20} line="strong" />
          </PictureButton>
          <PictureButton label="Close" onPress={() => pictures.close()}>
            <Picture icon="close" size={22} />
          </PictureButton>
        </View>
        <Stage all={all} index={index} isOpen={!leaving} />
        <View style={styles.under}>
          <Caption text={shown.text} />
        </View>
      </View>
    </Entering>
  );
}

function Caption({ text }: { text: string }) {
  const { pictures } = useEditor();
  const nameOf = useNamesIn(text);
  const styles = useStyles();
  const write = () => pictures.writeCaption();
  return (
    <Pressable role="button" onPress={write} style={styles.caption}>
      {text === "" ? (
        <Words kind="openedCaption" tone="label" style={styles.add}>
          Add a caption
        </Words>
      ) : (
        <WrittenWords pieces={piecesOf(text, nameOf)} kind="openedCaption" linksOpen={false} />
      )}
    </Pressable>
  );
}

function Stage({ all, index, isOpen }: { all: Shown[]; index: number; isOpen: boolean }) {
  const { pictures } = useEditor();
  const { spacing } = useDesign();
  const styles = useStyles();
  const stage = useRef<HostInstance>(null);
  const zooming = useRef<HTMLElement>(null);
  const [motions] = useState(() => ({ across: new Motion(index), down: new Motion(0) }));
  const { across, down } = motions;
  const [size, setSize] = useState<Size | null>(null);
  const aside = spacing.beside * 2;
  const room = size && { width: size.width - aside, height: size.height };
  const latest = useRef({ all, index, room });
  latest.current = { all, index, room };
  const shownId = all[index]?.id;
  const hasTurned = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another picture can have its place.
  useLayoutEffect(() => {
    if (!hasTurned.current) across.set(index);
    hasTurned.current = false;
  }, [across, index, shownId]);
  useLayoutEffect(() => {
    if (!stage.current) return;
    const element = elementOf(stage.current);
    const look = () => setSize({ width: element.offsetWidth, height: element.offsetHeight });
    look();
    const sizes = new ResizeObserver(look);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, []);
  useEffect(() => {
    if (!isOpen || !stage.current) return;
    const { turn, stop } = followFingers({
      stage: elementOf(stage.current),
      across,
      down,
      picture: () => zooming.current,
      bounds: () => {
        const { all, index, room } = latest.current;
        const picture = all[index]?.picture;
        if (!picture || !room) throw new Error("There's no picture to enlarge.");
        const shown = fitted(picture, room);
        return { shown, room, most: mostOf(picture, shown) };
      },
      index: () => latest.current.index,
      canTurn: (by) => latest.current.all[latest.current.index + by] !== undefined,
      turned: (by) => {
        hasTurned.current = true;
        pictures.turn(by);
      },
      close: () => pictures.close(),
    });
    const press = ({ key }: PageKey) => {
      if (key === "ArrowRight") turn(1);
      if (key === "ArrowLeft") turn(-1);
    };
    const stopKeys = followKeys(press);
    return () => {
      stopKeys();
      stop();
    };
  }, [isOpen, across, down, pictures]);
  const width = size?.width ?? 0;
  const ends = [-1, all.length];
  return (
    <View ref={stage} style={[styles.stage, clipped]}>
      <MovedView motion={down} look={pulled} style={StyleSheet.absoluteFill}>
        <MovedView
          motion={across}
          look={{ translateX: { at: ends, is: ends.map((end) => -end * width) } }}
          style={StyleSheet.absoluteFill}
        >
          {room
            ? all.slice(Math.max(0, index - 1), index + 2).map(({ id, picture, text }) => {
                const shown = fitted(picture, room);
                const isShown = id === shownId;
                return (
                  <View
                    key={id}
                    {...inertWhen(!isShown)}
                    style={[
                      styles.place,
                      { left: width * all.findIndex((each) => each.id === id), width },
                    ]}
                  >
                    <View
                      ref={(view) => {
                        if (view && isShown) zooming.current = elementOf(view);
                      }}
                      {...saidAsPicture(text || "Picture")}
                      style={[styles.picture, clipped, shown]}
                    >
                      <Photo picture={picture} width={shown.width} ahead />
                    </View>
                  </View>
                );
              })
            : null}
        </MovedView>
      </MovedView>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, edges, grow, radii, sizes, spacing }) => ({
  desk: { flex: 1, backgroundColor: colours.desk, outlineWidth: 0 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    height: edges.top + sizes.bar,
    paddingTop: edges.top + grow(5),
    paddingLeft: spacing.page,
    paddingRight: spacing.beside,
  },
  name: { flex: 1, minWidth: 0 },
  stage: { flex: 1, minHeight: 0, touchAction: "none", userSelect: "none" } as object,
  place: {
    position: "absolute",
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  picture: { borderRadius: radii.openedPicture },
  under: {
    alignItems: "center",
    paddingTop: spacing.edge,
    paddingHorizontal: spacing.dialog,
    paddingBottom: edges.bottom + spacing.close,
  },
  caption: {
    minHeight: sizes.touch,
    maxWidth: grow(560),
    justifyContent: "center",
    paddingVertical: spacing.close,
    paddingHorizontal: spacing.mark,
  },
  add: {
    textDecorationLine: "underline",
    textDecorationColor: colours.underline,
    textUnderlineOffset: 4,
  } as object,
}));
