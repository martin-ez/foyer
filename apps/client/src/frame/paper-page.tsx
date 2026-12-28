import { type ReactNode, use, useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  type HostInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import type { Hue, Pen } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { ItemName } from "../design/item-name";
import type { Mark } from "../design/mark";
import { ItemMark } from "../design/marks";
import { elementOf, scrollerOf } from "../design/moved-view";
import { ItemDab, PlacePaint } from "../design/paint";
import { movesAreInstant } from "../design/reduced-motion";
import { ScrollView } from "../design/scroll-view";
import { useTicking } from "../design/ticking";
import { fromCorner, keepsCaret, scrollsDown } from "../design/views";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { Bar } from "./bar";
import { useColumn } from "./column";
import { useCovered, useCoveredByMessage } from "./covered";
import { PagePartsContext, useFading, usePart } from "./parts";
import { Store, useStore } from "./store";
import { TickButton } from "./tick-button";
import { TopOfPage } from "./top-of-page";

/** The page of a place or a space, or one of Settings' own: its name in large letters under its
 *  watercolour, whose shapes `seed` decides, with what's beside the name, such as the day, and
 *  what's on the page. One that `wears` a dab has only that in its corner, or nothing at all. */
export function PlacePage({
  seed,
  name,
  hue,
  beside,
  wears = "band",
  end,
  field,
  nameless,
  children,
}: {
  seed: string;
  name: string;
  hue: Hue;
  beside?: string;
  wears?: "band" | "dab" | "nothing";
  /** What's at the end of its bar. */
  end?: ReactNode;
  /** What lies over the name, for someone to change it. */
  field?: ReactNode;
  /** What the title says in place of a name while there's none. */
  nameless?: string;
  children: ReactNode;
}) {
  const fading = useFading();
  const styles = useStyles();
  const paint = { seed, hue };
  return (
    <Page
      name={name}
      paint={wears === "band" ? paint : null}
      end={end}
      behind={
        wears === "band" ? (
          <PlacePaint {...paint} />
        ) : wears === "dab" ? (
          <ItemDab {...paint} />
        ) : null
      }
    >
      <PlaceTitle name={name} beside={beside} field={field} nameless={nameless} />
      <View ref={fading} style={styles.rest}>
        {children}
      </View>
    </Page>
  );
}

/** The name of a place in large letters, with what's beside it. */
export function PlaceTitle({
  name,
  beside,
  field,
  nameless,
}: {
  name: string;
  beside?: string | undefined;
  field?: ReactNode;
  nameless?: string | undefined;
}) {
  const parts = use(PagePartsContext);
  const styles = useStyles();
  return (
    <View style={styles.placeTitle}>
      <WholeWords
        words={name}
        kind="placeTitle"
        isTyped={field !== undefined}
        style={styles.nameAndBeside}
      >
        {(shown) => (
          <>
            <View
              ref={(view) => {
                parts.title.name = view && elementOf(view);
                parts.heading = parts.title.name;
              }}
              role="heading"
              aria-level={1}
              tabIndex={-1}
              style={[styles.quiet, fromCorner, field !== undefined && styles.whole]}
            >
              <View aria-hidden={field ? true : undefined} style={styles.under}>
                <Words kind="placeTitle" tone={name === "" ? "faint" : "ink"}>
                  {shown || nameless}
                </Words>
              </View>
              {field}
            </View>
            {beside ? <Words kind="besideTitle">{beside}</Words> : null}
          </>
        )}
      </WholeWords>
    </View>
  );
}

/** The page of an item: its mark and name grown from its row, one pale dab of its colour in the
 *  corner, the line that says when it is and where it lives, and what's on the page. */
export function ItemPage({
  id,
  dab,
  end,
  facts,
  children,
  ...title
}: ItemTitleProps & {
  id: string;
  /** The colour of the dab, when that isn't the mark's. */
  dab?: Hue;
  /** What's at the end of its bar. */
  end?: ReactNode;
  facts?: ReactNode;
  children: ReactNode;
}) {
  const fading = useFading();
  const styles = useStyles();
  const { name, hue, tickedBy, onTick } = title;
  const canBeDone = tickedBy !== undefined || onTick !== undefined;
  return (
    <Page
      name={name}
      paint={null}
      end={end}
      behind={
        <ItemDab
          seed={id}
          hue={dab ?? hue}
          {...(canBeDone ? { done: tickedBy !== undefined } : {})}
        />
      }
    >
      <ItemTitle {...title} />
      <View ref={fading} style={styles.rest}>
        {facts}
        {children}
      </View>
    </Page>
  );
}

type ItemTitleProps = {
  name: string;
  hue: Hue;
  mark: Mark;
  tickedBy?: Pen;
  /** Ticks the item, or unticks it, when it's a task. */
  onTick?: () => void;
  /** Changes the item's mark, when it isn't one. */
  onMark?: () => void;
  /** What lies over the name, for someone to change it. */
  field?: ReactNode;
  /** What the title says in place of a name while there's none. */
  nameless?: string;
  /** Whether a draft writes the name. */
  pencilled?: boolean;
};

/** The title of an item's page: its mark and its name, which grow from its row. */
export function ItemTitle({
  name,
  hue,
  mark,
  tickedBy,
  onTick,
  onMark,
  field,
  nameless,
  pencilled = false,
}: ItemTitleProps) {
  const parts = use(PagePartsContext);
  const styles = useStyles();
  const ticking = useTicking(tickedBy !== undefined);
  return (
    <View style={styles.itemTitle}>
      <View style={styles.titleMark}>
        <ItemMark
          ref={(view) => {
            parts.title.mark = view && elementOf(view);
          }}
          mark={mark}
          hue={hue}
          large
          ticking={ticking.motion}
          {...(tickedBy ? { tickedBy } : {})}
        />
        {onTick ? (
          <TickButton
            name={name}
            ticked={tickedBy !== undefined}
            onPress={onTick}
            style={styles.titleTick}
          />
        ) : onMark ? (
          <Pressable
            role="button"
            aria-label="Change its icon"
            {...keepsCaret}
            onPress={onMark}
            style={[styles.titleTick, styles.titleIcon]}
          />
        ) : null}
      </View>
      <View
        ref={(view) => {
          parts.heading = view && elementOf(view);
        }}
        role="heading"
        aria-level={1}
        tabIndex={-1}
        style={[styles.itemName, styles.quiet]}
      >
        <WholeWords words={name} kind="itemTitle" isTyped={field !== undefined}>
          {(shown) => (
            <>
              <View aria-hidden={field ? true : undefined} style={styles.under}>
                <ItemName
                  ref={(view) => {
                    parts.title.name = view && elementOf(view);
                  }}
                  name={shown}
                  kind="itemTitle"
                  ticking={ticking}
                  pencilled={pencilled}
                  {...(nameless ? { nameless } : {})}
                  {...(tickedBy ? { tickedBy } : {})}
                />
              </View>
              {field}
            </>
          )}
        </WholeWords>
      </View>
    </View>
  );
}

const titleGoneAfter = { onPhone: 44, onColumn: 60 };

/** Any page: what scrolls, over what's painted `behind` it and under the bar, which says its `name`
 *  over its `paint` once the title is out of sight. */
export function Page({
  name,
  paint,
  behind,
  end,
  isWhole = false,
  isStill = false,
  children,
}: {
  name: string;
  paint: { seed: string; hue: Hue } | null;
  behind: ReactNode;
  /** What's at the end of the bar. */
  end?: ReactNode;
  /** Whether what's on it is as wide as its column, however wide that is, as a month is. */
  isWhole?: boolean;
  /** Whether it's as tall as the screen and stays there, for what's on it to scroll by itself. */
  isStill?: boolean;
  children: ReactNode;
}) {
  const column = useColumn();
  const styles = useStyles();
  const parts = use(PagePartsContext);
  const { edges, grow, sizes, spacing } = useDesign();
  const words = usePart(parts, "words");
  const fadingPaint = useFading();
  const isPainted = paint !== null;
  const behindPage = useCallback(
    (view: HostInstance | null) => {
      parts.paint = isPainted && view ? elementOf(view) : null;
      return fadingPaint(view);
    },
    [parts, isPainted, fadingPaint],
  );
  const scroller = useRef<ScrollViewInstance>(null);
  const titleGone = useRef(new Store(false)).current;
  const scroll = useCallback(
    (view: ScrollViewInstance | null) => {
      scroller.current = view;
      parts.scroll = scrollerOf(view);
    },
    [parts],
  );
  const goneAfter = grow(column ? titleGoneAfter.onColumn : titleGoneAfter.onPhone);
  const reach = useStore(parts.reach);
  useLayoutEffect(() => () => parts.reach.set(0), [parts]);
  const scrolled = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    titleGone.set(contentOffset.y > goneAfter);
    const end = contentOffset.y + layoutMeasurement.height;
    if (end > reach - 1) return;
    const isNeeded = contentOffset.y > 0 && contentSize.height < reach + 1;
    parts.reach.set(isNeeded ? end : 0);
  };
  const paper = {
    minHeight: reach,
    paddingTop: edges.top + sizes.bar + sizes.underBar,
    ...(isStill ? places.still : { flexGrow: 1, paddingBottom: edges.bottom + spacing.pageEnd }),
  };
  return (
    <View
      ref={(view) => {
        parts.moved = view && elementOf(view);
      }}
      style={StyleSheet.absoluteFill}
    >
      {paint ? <TopOfPage {...paint} /> : null}
      <ScrollView
        ref={scroll}
        onScroll={scrolled}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        style={[StyleSheet.absoluteFill, scrollsDown]}
        contentContainerStyle={paper}
      >
        <View ref={behindPage} style={[places.behind, fromCorner]}>
          {behind}
        </View>
        <View
          ref={words}
          style={[
            isStill ? places.still : styles.rest,
            column !== null && !isWhole && styles.words,
          ]}
        >
          {children}
          {isStill ? null : <RoomForCover />}
        </View>
      </ScrollView>
      <Bar
        name={name}
        paint={paint}
        titleGone={titleGone}
        end={end}
        onTop={() => scroller.current?.scrollTo({ y: 0, animated: !movesAreInstant() })}
      />
    </View>
  );
}

/** Room at the end of what scrolls, for as much of it as something covers beyond the space that's
 *  there already. What a message needs stays until nothing else covers the page, so that nothing
 *  moves as the message goes. */
export function RoomForCover() {
  const { edges, spacing } = useDesign();
  const under = useCovered();
  const message = useCoveredByMessage();
  const [kept, setKept] = useState(0);
  const forMessage = under > 0 ? Math.max(kept, message) : 0;
  if (forMessage !== kept) setKept(forMessage);
  const height = Math.max(0, under + forMessage - edges.bottom - spacing.pageEnd);
  return <View style={{ height }} />;
}

const places = StyleSheet.create({
  behind: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
  still: { flex: 1, minHeight: 0 },
});

const useStyles = stylesFrom(({ beside, grow, sizes, spacing }) => ({
  words: {
    width: "100%",
    maxWidth: beside.words,
    marginHorizontal: "auto",
    paddingHorizontal: beside.aroundWords,
  },
  placeTitle: { paddingHorizontal: spacing.page, paddingBottom: spacing.heading },
  nameAndBeside: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: spacing.beside,
  },
  whole: { width: "100%" },
  quiet: { maxWidth: "100%", outlineWidth: 0 },
  itemTitle: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.largeMark,
    paddingTop: spacing.close - 2,
    paddingHorizontal: spacing.page,
  },
  titleMark: { paddingTop: grow(6), marginHorizontal: grow(-1) },
  titleTick: { left: grow(-10), top: grow(-4) },
  titleIcon: {
    position: "absolute",
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: sizes.touch,
  },
  under: { zIndex: 1, pointerEvents: "none" },
  itemName: { flex: 1, minWidth: 0 },
  rest: { flexGrow: 1 },
}));
