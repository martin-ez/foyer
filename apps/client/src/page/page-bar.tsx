import { Pressable, StyleSheet, Text, View } from "react-native";
import { PictureButton } from "../design/buttons";
import { Picture } from "../design/pictures";
import { text } from "../design/styles";
import { boxShadow, colours, depth, pressedSink, radii, sizes, spacing } from "../design/tokens";
import { Arrows } from "../shell/title-row";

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

/** How far a picture alone in a touch target reaches past its picture on each side. */
const pictureReach = (sizes.touchTarget - sizes.icon.large) / 2;

/** The bar above a page beside a list, `width` points wide, as the page is: what the page is, and
 *  `where` it is, such as Page 11 of 12, with `turning`'s arrows, and the button that gives it the
 *  whole width. Above a day's page, only Page and that button. */
export function PageBar({
  kind,
  where,
  turning,
  width,
  onWholeWidth,
}: {
  kind: PageKind;
  where?: string;
  turning?: Turning;
  width?: number;
  onWholeWidth: () => void;
}) {
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={words[kind].label}
      style={[styles.bar, width === undefined ? null : { width }]}
    >
      <Text style={text.heading}>{words[kind].bar}</Text>
      {where ? <Text style={text.subtitle}>{where}</Text> : null}
      <View style={styles.end}>
        {turning ? <Arrows unit="page" {...turning} /> : null}
        <PictureButton
          label={`Give ${words[kind].page} the whole width`}
          picture="outward"
          onPress={onWholeWidth}
        />
      </View>
    </View>
  );
}

/** The button before a view's title, while its page has the whole width, that brings the list
 *  back beside the page. */
export function BringListBack({ kind, onPress }: { kind: PageKind; onPress: () => void }) {
  return (
    <PictureButton
      label={`Bring the list back beside ${words[kind].beside}`}
      picture="inward"
      onPress={onPress}
    />
  );
}

/** The edge of the next page, or the next day's, peeking in at the right of a page with the whole
 *  width, from `top` points down, with a round button in it. Tapping either turns to it. */
export function TurningEdge({
  kind,
  top,
  onTurn,
}: {
  kind: PageKind;
  top: number;
  onTurn: () => void;
}) {
  return (
    <View style={styles.edge}>
      <Pressable
        accessible={false}
        focusable={false}
        onPress={onTurn}
        style={[styles.nextPage, { top }]}
      />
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
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: sizes.touchTarget,
    marginTop: spacing.small,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: spacing.small,
  },
  end: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
    marginRight: -pictureReach,
  },
  edge: { flex: 1 },
  nextPage: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colours.page,
    boxShadow: boxShadow([...depth.binding, ...depth.page]),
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
