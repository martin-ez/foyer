import type { PageSize } from "@foyer/shared";
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Animated,
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Canvas, Group } from "react-native-skia";
import { PictureButton, Sinking } from "../design/buttons";
import { moveAt, reducingMotion } from "../design/motion";
import { Picture } from "../design/pictures";
import { clipped, text } from "../design/styles";
import { boxShadow, colours, depth, lines, paces, radii, sizes, spacing } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { Arrows } from "../shell/title-row";
import { Printed, type Ruling } from "./page-drawing";
import { type PageMap, pointOnMap } from "./page-map";
import { usePageTools } from "./page-tools";
import type { Size } from "./sheet-camera";
import { tapSlop } from "./sticker-drag";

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

/** The bar above a page, `width` points wide and `inset` as the page is, or else stretched: what it
 *  is, `where` it is, its tools, `turning`'s arrows and any button for the whole width. The tools
 *  wrap under the rest when they don't fit, and the text's tools take the whole bar. */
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
  onWholeWidth?: () => void;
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
  const sized = width === undefined ? styles.stretched : { width, marginLeft: inset };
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
            {onWholeWidth ? (
              <PictureButton
                label={`Give ${words[kind].page} the whole width`}
                picture="outward"
                onPress={onWholeWidth}
              />
            ) : null}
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

/** The strip across the top a page's bar folds into edge to edge: ‹ with the view's `name`, which
 *  steps back where `back` says, and `where` the page is. It shows `shown` of the way, from 0 to
 *  1, and fades while the Pencil is `writing`. */
export function PageStrip({
  name,
  where,
  back,
  shown,
  writing,
  onBack,
  map,
  onEdge,
}: {
  name: string;
  where?: string;
  back: string;
  shown: number;
  writing: boolean;
  onBack: () => void;
  /** Where the page lies, which the strip maps once it's larger than the screen. */
  map?: PageMap;
  /** Lays the page back edge to edge, as tapping its map does. */
  onEdge?: () => void;
}) {
  const [faded] = useState(() => new Animated.Value(writing ? 0 : 1));
  useEffect(() => {
    const to = writing ? 0 : 1;
    if (reducingMotion()) {
      faded.setValue(to);
      return;
    }
    const fading = moveAt(faded, to, paces.fade, false);
    fading.start();
    return () => fading.stop();
  }, [faded, writing]);
  const showing = Math.min(1, Math.max(0, shown));
  return (
    <Animated.View
      style={[styles.strip, { opacity: Animated.multiply(faded, showing) }]}
      pointerEvents={showing < 1 || writing ? "none" : "box-none"}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={back}
        hitSlop={(sizes.touchTarget - sizes.strip) / 2}
        onPress={onBack}
        style={styles.back}
      >
        <Picture picture="previous" size={sizes.mark.small} colour={colours.label} />
        <Text style={text.detail} numberOfLines={1}>
          {name}
        </Text>
      </Pressable>
      <View style={styles.stripEnd}>
        {map && onEdge ? <MapInStrip map={map} onTap={onEdge} /> : null}
        {where ? (
          <Text style={text.detail} numberOfLines={1}>
            {where}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** A small map of a page larger than the screen, in its strip, with what shows of it marked. A tap
 *  lays the page back edge to edge, and dragging moves the mark, and the page with it. */
function MapInStrip({ map, onTap }: { map: PageMap; onTap: () => void }) {
  const mapped = useSyncExternalStore(map.subscribe, map.mapped, map.mapped);
  const page = mapped?.page;
  const height = sizes.pageMap.height;
  const width = page && page.height > 0 ? (height * page.width) / page.height : 0;
  const tapped = useRef(onTap);
  tapped.current = onTap;
  const size = useRef({ width, height, page });
  size.current = { width, height, page };
  const dragging = useMemo(() => {
    let from: { x: number; y: number } | null = null;
    let moved = false;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const { page } = size.current;
        const shares = map.shares();
        moved = false;
        from = page
          ? {
              x: (shares.left + shares.width / 2) * page.width,
              y: (shares.top + shares.height / 2) * page.height,
            }
          : null;
      },
      onPanResponderMove: (event) => {
        const { dx, dy } = fingerOf(event);
        const { page, width, height } = size.current;
        if (!from || !page || !(width > 0)) return;
        if (!moved && Math.hypot(dx, dy) < tapSlop) return;
        moved = true;
        const on = pointOnMap(
          { x: (from.x / page.width) * width + dx, y: (from.y / page.height) * height + dy },
          { width, height },
          page,
        );
        map.goTo(on);
      },
      onPanResponderRelease: () => {
        if (!moved) tapped.current();
        from = null;
      },
      onPanResponderTerminate: () => {
        from = null;
      },
    });
  }, [map]);
  if (!page || !(width > 0)) return null;
  const least = Math.min(0.99, Math.max(0.01, sizes.pageMap.mark / Math.min(width, height)));
  const atLeast = (share: Animated.Value) =>
    share.interpolate({
      inputRange: [0, least, 1],
      outputRange: [least, least, 1],
      extrapolate: "clamp",
    });
  const { left, top, width: wide, height: tall } = map.shown;
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel="Where you are on the page"
      accessibilityHint="Lays the page back edge to edge"
      onAccessibilityTap={onTap}
      hitSlop={(sizes.touchTarget - height) / 2}
      style={[styles.map, { width, height }]}
      {...dragging.panHandlers}
    >
      <Animated.View
        style={[
          styles.mapMark,
          {
            width,
            height,
            transform: [
              { translateX: Animated.multiply(left, width) },
              { translateY: Animated.multiply(top, height) },
              { scaleX: atLeast(wide) },
              { scaleY: atLeast(tall) },
            ],
          },
        ]}
      />
    </View>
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
          <Sinking
            accessibilityRole="button"
            accessibilityLabel={`Turn to ${words[kind].next}`}
            hitSlop={(sizes.touchTarget - sizes.nextPage.button) / 2}
            onPress={onTurn}
            look={() => styles.turn}
          >
            <Picture picture="next" size={sizes.icon.small} colour={colours.strong} />
          </Sinking>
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
  stretched: { alignSelf: "stretch" },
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
    ...clipped,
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
  strip: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: sizes.strip,
    zIndex: 3,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    backgroundColor: colours.strip,
    borderBottomWidth: lines.hairline,
    borderBottomColor: colours.rule,
  },
  back: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
  stripEnd: { flexDirection: "row", alignItems: "center", gap: spacing.medium, flexShrink: 0 },
  map: {
    backgroundColor: colours.page,
    borderWidth: lines.hairline,
    borderColor: colours.outline,
    ...clipped,
  },
  mapMark: {
    position: "absolute",
    left: 0,
    top: 0,
    transformOrigin: "top left",
    backgroundColor: colours.shading,
    pointerEvents: "none",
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
});
