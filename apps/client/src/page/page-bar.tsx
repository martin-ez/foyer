import type { PageSize } from "@foyer/shared";
import { createContext, type ReactNode, use, useState } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import { Canvas, Group } from "react-native-skia";
import { PictureButton } from "../design/buttons";
import { Picture } from "../design/pictures";
import { text } from "../design/styles";
import { boxShadow, colours, depth, pressedSink, radii, sizes, spacing } from "../design/tokens";
import { Arrows } from "../shell/title-row";
import { Printed, type Ruling } from "./page-drawing";
import { usePageTools } from "./page-tools";
import type { Size } from "./sheet-camera";

/** The kind of page that lies beside a list: a notebook's, or a day's. */
export type PageKind = "notebook" | "day";

/** Arrows that turn the pages of a notebook, faint where they can't. */
export type Turning = {
  canGoBack: boolean;
  canGoOn: boolean;
  onStep: (steps: -1 | 1) => void;
};

const words = {
  notebook: {
    bar: "Notebook",
    label: "The notebook",
    page: "the notebook",
    beside: "the notebook",
    next: "the next page",
  },
  day: {
    bar: "Page",
    label: "The day's page",
    page: "the page",
    beside: "the day's page",
    next: "the next day",
  },
} as const satisfies Record<PageKind, Record<string, string>>;

const pictureReach = (sizes.touchTarget - sizes.icon.large) / 2;

/** The bar above a page beside a list, `width` points wide, as the page is, and over it, `inset`
 *  points right of the middle of the page's column, as far as the page lies: what the page is, and
 *  `where` it is, such as Page 11 of 12, the page's tools, `turning`'s arrows, and the button that
 *  gives it the whole width. Above a day's page, only Page, its tools and that button. The tools go
 *  on a line of their own under the rest where they don't fit beside it, and while the page's
 *  text's tools take the whole bar, they're all it holds. */
export function PageBar({
  kind,
  where,
  turning,
  width,
  inset = 0,
  onWholeWidth,
}: {
  kind: PageKind;
  where?: string;
  turning?: Turning;
  width?: number;
  inset?: number;
  onWholeWidth: () => void;
}) {
  const tools = usePageTools();
  const [widths, setWidths] = useState<Widths>({ bar: 0, words: 0, tools: 0, end: 0 });
  const measure =
    (part: keyof Widths) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const measured = nativeEvent.layout.width;
      setWidths((was) => (was[part] === measured ? was : { ...was, [part]: measured }));
    };
  const fits =
    widths.words + widths.tools + widths.end - pictureReach + spacing.small * 2 <= widths.bar;
  const label = words[kind].label;
  const sized = { width, marginLeft: inset };
  if (tools?.whole) {
    return (
      <View accessibilityRole="toolbar" accessibilityLabel={label} style={[styles.bar, sized]}>
        <View style={styles.line}>{tools.tools}</View>
      </View>
    );
  }
  const shownTools = tools ? (
    <View style={fits ? styles.tools : styles.toolsUnder} onLayout={measure("tools")}>
      {tools.tools}
    </View>
  ) : null;
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={label}
      style={[styles.bar, sized]}
      onLayout={measure("bar")}
    >
      <View style={styles.line}>
        <View style={styles.words} onLayout={measure("words")}>
          <Text style={text.heading}>{words[kind].bar}</Text>
          {where ? <Text style={text.subtitle}>{where}</Text> : null}
        </View>
        <View style={styles.end}>
          {fits ? shownTools : null}
          <View style={styles.row} onLayout={measure("end")}>
            {turning ? <Arrows unit="page" {...turning} /> : null}
            <PictureButton
              label={`Give ${words[kind].page} the whole width`}
              picture="outward"
              onPress={onWholeWidth}
            />
          </View>
        </View>
      </View>
      {fits ? null : shownTools}
    </View>
  );
}

type Widths = { bar: number; words: number; tools: number; end: number };

/** Brings the list back beside the page of the view, as far as the page has spread. */
export const BringListBackContext = createContext<() => void>(() => {});

/** The button before a view's title, while its page has spread from beside the list, that brings
 *  the list back beside the page. */
export function BringListBack({ kind }: { kind: PageKind }) {
  const bringListBack = use(BringListBackContext);
  return (
    <PictureButton
      label={`Bring the list back beside ${words[kind].beside}`}
      picture="inward"
      onPress={bringListBack}
    />
  );
}

/** What's printed on the next page, for its edge to show: its size, what's printed on it, such as
 *  its guides, and views printed on it, laid out in its points, such as a note's head. */
export type NextPage = { size: PageSize; ruling?: Ruling; printed?: ReactNode };

/** The edge of the next page, or the next day's, peeking in at the right of a page from `top`
 *  points down, which turns to it, as its round `button` does where there's room for one. It shows
 *  what's printed on the `next` page, `scale` times its size, as the page beside it is. */
export function TurningEdge({
  kind,
  top,
  next,
  scale = 0,
  button = true,
  onTurn,
}: {
  kind: PageKind;
  top: number;
  next?: NextPage;
  scale?: number;
  button?: boolean;
  onTurn: () => void;
}) {
  return (
    <View style={styles.edge}>
      <Pressable
        accessible={!button}
        accessibilityRole={button ? undefined : "button"}
        accessibilityLabel={button ? undefined : `Turn to ${words[kind].next}`}
        focusable={!button}
        onPress={onTurn}
        style={[styles.nextPage, { top }]}
      >
        {next && scale > 0 ? <PrintedOnNext next={next} scale={scale} /> : null}
      </Pressable>
      {button ? (
        <View style={styles.middle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Turn to ${words[kind].next}`}
            hitSlop={(sizes.touchTarget - sizes.nextPage.button) / 2}
            onPress={onTurn}
            style={({ pressed }) => [styles.turn, pressed ? styles.pressed : null]}
          >
            <Picture picture="next" size={sizes.icon.small} colour={colours.strong} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** What's printed on the `next` page, `scale` times its size, filling the view that holds it. */
export function PrintedOnNext({ next, scale }: { next: NextPage; scale: number }) {
  const [shown, setShown] = useState<Size | null>(null);
  const { ruling, printed, size } = next;
  return (
    <View
      style={styles.printed}
      onLayout={({ nativeEvent }) =>
        setShown({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
      }
    >
      {ruling && shown ? (
        <Canvas style={shown}>
          <Group transform={[{ scale }]}>
            <Printed ruling={ruling} />
          </Group>
        </Canvas>
      ) : null}
      {printed ? (
        <View
          style={[
            styles.onNext,
            { width: size.width, height: size.height },
            { transform: [{ scale }] },
          ]}
        >
          {printed}
        </View>
      ) : null}
    </View>
  );
}

/** The edge of a notebook's back cover, `width` points of it, in its `colour`, lying at the right
 *  of its last page with the whole width, from `top` points down, as the next page would. */
export function BackCover({ colour, top, width }: { colour: string; top: number; width: number }) {
  return <View aria-hidden style={[styles.cover, { top, width, backgroundColor: colour }]} />;
}

const styles = StyleSheet.create({
  bar: { zIndex: 1, marginTop: spacing.small, alignSelf: "center" },
  line: {
    height: sizes.touchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
  },
  words: { flexDirection: "row", alignItems: "center", gap: spacing.small, flexShrink: 0 },
  tools: { flexShrink: 0 },
  toolsUnder: { alignSelf: "flex-end", marginRight: -pictureReach },
  end: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    flexShrink: 0,
    marginLeft: "auto",
    marginRight: -pictureReach,
  },
  row: { flexDirection: "row", alignItems: "center" },
  edge: { flex: 1 },
  nextPage: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colours.page,
    boxShadow: boxShadow([...depth.binding, ...depth.page]),
  },
  printed: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    overflow: "hidden",
    pointerEvents: "none",
  },
  onNext: { position: "absolute", left: 0, top: 0, transformOrigin: "top left" },
  cover: {
    position: "absolute",
    left: 0,
    bottom: 0,
    borderTopRightRadius: radii.cover,
    borderBottomRightRadius: radii.cover,
    boxShadow: boxShadow([...depth.cover, ...depth.page]),
  },
  middle: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "box-none",
  },
  turn: {
    width: sizes.nextPage.button,
    height: sizes.nextPage.button,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(depth.overPage),
  },
  pressed: { transform: [{ translateY: pressedSink }] },
});
