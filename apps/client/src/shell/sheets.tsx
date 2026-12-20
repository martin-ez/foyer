import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Animated,
  type HostInstance,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RoundButton } from "../design/buttons";
import { letGo, moveAt, useReduceMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { clipped, sheet, text, useLayout } from "../design/styles";
import {
  boxShadow,
  colours,
  depth,
  letGoPoints,
  lines,
  paces,
  radii,
  spacing,
} from "../design/tokens";
import { fingerOf } from "../design/touches";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";
import { useUntakenEscape } from "./escape-key";
import { useCovered, useInFront } from "./in-front";
import { useKeyboardHeight } from "./keyboard-height";
import { usePaletteHeight } from "./palette-height";
import { useHoldsReload } from "./reload-holds";
import { type SheetPlace, type SheetWidth, sheetPlace } from "./sheet-place";

const useNativeDriver = Platform.OS !== "web";
const pullAfterPoints = 8;

type Shown = {
  id: string;
  label: string;
  width: SheetWidth;
  asking: boolean;
  besideCloses: boolean;
  close: () => void;
  escape: () => void;
  content: ReactNode;
  above: ReactNode;
  below: ReactNode;
  inView: boolean;
  away: boolean;
  leaving: boolean;
};

type Snapshot = { sheets: readonly Shown[]; list: RefObject<HostInstance | null> | null };

class SheetsStore {
  #snapshot: Snapshot = { sheets: [], list: null };
  #lists: RefObject<HostInstance | null>[] = [];
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = () => this.#snapshot;

  show(sheet: Omit<Shown, "leaving">) {
    const { sheets } = this.#snapshot;
    const shown = { ...sheet, leaving: false };
    this.#set({
      sheets: sheets.some(({ id }) => id === sheet.id)
        ? sheets.map((was) => (was.id === sheet.id ? shown : was))
        : [...sheets, shown],
    });
  }

  hide(id: string) {
    this.#set({
      sheets: this.#snapshot.sheets.map((was) => (was.id === id ? { ...was, leaving: true } : was)),
    });
  }

  /** Closes what the sheet in front has open, or else that sheet: the last opened that's neither
   *  leaving nor away. */
  escape() {
    this.#snapshot.sheets.findLast((shown) => !shown.leaving && !shown.away)?.escape();
  }

  remove(id: string) {
    const { sheets } = this.#snapshot;
    if (sheets.some((was) => was.id === id && was.leaving))
      this.#set({ sheets: sheets.filter((was) => was.id !== id) });
  }

  holdList(list: RefObject<HostInstance | null>) {
    this.#lists = [...this.#lists, list];
    this.#set({ list });
    return () => {
      this.#lists = this.#lists.filter((held) => held !== list);
      this.#set({ list: this.#lists.at(-1) ?? null });
    };
  }

  #set(change: Partial<Snapshot>) {
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener();
  }
}

const SheetsContext = createContext<SheetsStore | null>(null);
const AwayContext = createContext<boolean | null>(null);

/** Lets the views inside it open sheets with `Sheet`, which `SheetLayer` draws over them. */
export function SheetsProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new SheetsStore());
  return <SheetsContext value={store}>{children}</SheetsContext>;
}

/** Holds a view: the sheets opened inside it lie over its list, and go down while `away`, such as
 *  while all the cards show, coming back once it's not. */
export function SheetsAway({ away, children }: { away: boolean; children: ReactNode }) {
  return <AwayContext value={away}>{children}</AwayContext>;
}

function useSheets(): SheetsStore {
  const store = use(SheetsContext);
  if (!store) throw new Error("Sheets need a SheetsProvider around them.");
  return store;
}

/** A sheet over the view, holding `children`, while this is drawn and its view is in front. On a
 *  phone it rises from the foot, over the view dimmed behind it; on a wide screen it lies at the
 *  foot of the view's list, never over the page beside it. */
export function Sheet({
  label,
  width = "question",
  asking = false,
  besideCloses = false,
  aside = false,
  onClose,
  closeOpened = null,
  above = null,
  below = null,
  children,
}: {
  /** What the sheet is, for screen readers. */
  label: string;
  width?: SheetWidth;
  /** Waits for an answer: dims the view on every screen, and a tap beside it does nothing. */
  asking?: boolean;
  /** Closes it at a tap beside it on a wide screen too, where the view isn't dimmed behind it. */
  besideCloses?: boolean;
  /** Goes down while it's true, such as under a page opened from it, keeping what it holds, and
   *  comes back once it's not. */
  aside?: boolean;
  /** Closes it, by its Close button, Escape or VoiceOver's escape, or on a phone by pulling it
   *  down or tapping beside it. */
  onClose: () => void;
  /** Closes what it has open, such as a menu or a panel, which Escape and VoiceOver's escape
   *  close before the sheet. Null while nothing is open. */
  closeOpened?: (() => void) | null;
  /** Lies over its top edge and moves with it, such as a menu lifted out of it. */
  above?: ReactNode;
  /** On a phone, lies across the foot of the screen under it, in the keyboard's place, and the
   *  sheet rises to hold it there, such as the capture's month: drawn only on a phone, so a view
   *  draws what it holds in the sheet itself on a wide screen. */
  below?: ReactNode;
  children: ReactNode;
}) {
  const store = useSheets();
  const id = useId();
  const covered = useCovered();
  const inFront = useInFront() && !covered;
  const away = use(AwayContext);
  const latest = useRef({ onClose, closeOpened });
  latest.current = { onClose, closeOpened };
  useHoldsReload(true);
  useLayoutEffect(() => {
    if (inFront)
      store.show({
        id,
        label,
        width,
        asking,
        besideCloses,
        close: () => latest.current.onClose(),
        escape: () => (latest.current.closeOpened ?? latest.current.onClose)(),
        content: children,
        above,
        below,
        inView: away !== null,
        away: away === true || aside,
      });
  });
  useLayoutEffect(() => {
    if (!inFront) return;
    return () => store.hide(id);
  }, [inFront, store, id]);
  return null;
}

/** Lays sheets over `list` on a wide screen while `holding`, rather than in the middle of the
 *  view. */
export function useSheetsOverList(list: RefObject<HostInstance | null>, holding: boolean) {
  const store = useSheets();
  const covered = useCovered();
  const inFront = useInFront() && !covered;
  useLayoutEffect(
    () => (holding && inFront ? store.holdList(list) : undefined),
    [holding, inFront, store, list],
  );
}

/** Where the list that the view in front holds with `useSheetsOverList` lies on a wide screen, as a
 *  box in `layer`'s points, measured whenever `measuring` starts and when `measure` is called, such
 *  as once the layer is laid out. Null on a phone, or while no list is held. */
export function useHeldList(
  layer: RefObject<HostInstance | null>,
  measuring: boolean,
): { box: Box | null; measure: () => void } {
  const store = useSheets();
  const { list } = useSyncExternalStore(store.subscribe, store.snapshot);
  const { wide } = useLayout();
  const [box, setBox] = useState<Box | null>(null);
  const measure = useCallback(() => {
    const over = layer.current;
    const column = list?.current;
    if (!wide || !over || !column) {
      setBox(null);
      return;
    }
    over.measureInWindow((x, y) =>
      column.measureInWindow((left, top, width, height) =>
        setBox({ left: left - x, top: top - y, width, height }),
      ),
    );
  }, [wide, layer, list]);
  useEffect(() => {
    if (measuring) measure();
  }, [measuring, measure]);
  return { box, measure };
}

/** The heading across the top of a sheet, over a faint red rule, as on an index card: a question,
 *  or a `label` naming what the sheet is for. With `onClose`, the sheet's Close button sits beside
 *  it. */
export function SheetHeading({
  title,
  label = false,
  onClose,
}: {
  title: string;
  label?: boolean;
  onClose?: () => void;
}) {
  return (
    <View style={styles.heading}>
      <Text style={[label ? text.label : text.heading, styles.headingText]} role="heading">
        {title}
      </Text>
      {onClose ? (
        <View style={styles.close}>
          <RoundButton label="Close" picture="close" onPress={onClose} />
        </View>
      ) : null}
    </View>
  );
}

/** What a sheet holds under its heading, or `alone`, with no heading above it. */
export function SheetBody({ alone = false, children }: { alone?: boolean; children: ReactNode }) {
  return <View style={alone ? styles.alone : styles.body}>{children}</View>;
}

/** Draws the sheets open over the view, the last opened on top, each rising into its place and
 *  going back down once closed or away. Lay it over the whole frame. */
export function SheetLayer() {
  const store = useSheets();
  const { sheets } = useSyncExternalStore(store.subscribe, store.snapshot);
  const layout = useLayout();
  const insets = useSafeAreaInsets();
  const keyboard = Math.max(useKeyboardHeight(), usePaletteHeight());
  const layerRef = useRef<HostInstance>(null);
  const [layer, setLayer] = useState<Size>({ width: 0, height: 0 });
  const overList = sheets.some((shown) => shown.inView && !shown.away && !shown.leaving);
  const { box: listBox, measure: measureList } = useHeldList(layerRef, overList);
  useUntakenEscape(
    () => store.escape(),
    sheets.some((shown) => !shown.away && !shown.leaving),
  );

  return (
    <View
      ref={layerRef}
      style={styles.layer}
      onLayout={({ nativeEvent }) => {
        setLayer({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
        if (overList) measureList();
      }}
    >
      {sheets.map((shown) => (
        <PlacedSheet
          key={shown.id}
          shown={shown}
          placeOver={(under) =>
            sheetPlace({
              layer,
              layout,
              width: shown.width,
              keyboard: Math.max(keyboard, under),
              insets,
              list: shown.inView ? listBox : null,
            })
          }
          layerWidth={layer.width}
          footInset={insets.bottom}
          dimmed={!layout.wide || shown.asking}
          pullable={!layout.wide}
          onGone={() => store.remove(shown.id)}
        />
      ))}
    </View>
  );
}

function PlacedSheet({
  shown,
  placeOver,
  layerWidth,
  footInset,
  dimmed,
  pullable,
  onGone,
}: {
  shown: Shown;
  placeOver: (under: number) => SheetPlace;
  layerWidth: number;
  footInset: number;
  dimmed: boolean;
  pullable: boolean;
  onGone: () => void;
}) {
  const [motion] = useState(() => ({
    in: new Animated.Value(0),
    away: new Animated.Value(10_000),
    shift: new Animated.Value(0),
  }));
  const [height, setHeight] = useState(0);
  const reduce = useReduceMotion();
  const down = shown.leaving || shown.away;
  const held = pullable && !down ? shown.below : null;
  const [underHeight, setUnderHeight] = useState(0);
  const [lingering, setLingering] = useState<ReactNode>(null);
  const wasHeld = useRef<ReactNode>(null);
  const under = held !== null ? underHeight : 0;
  const place = placeOver(under);
  const below = height + place.bottom;
  const latest = useRef({ shown, height, below, down, onGone });
  latest.current = { shown, height, below, down, onGone };
  const [pull] = useState(
    () =>
      new PaperDrag(0, {
        rests: () => [0, latest.current.height],
        letGoAt: letGoPoints.pull,
        felt: true,
      }),
  );
  const pulledOff = useRef<{ speed: number } | null>(null);
  const bottomWas = useRef(place.bottom);
  const underWas = useRef(under);

  useLayoutEffect(() => {
    if (held === null && wasHeld.current !== null) setLingering(wasHeld.current);
    if (held !== null) setLingering(null);
    wasHeld.current = held;
  }, [held]);

  useLayoutEffect(() => {
    const moved = place.bottom - bottomWas.current;
    const changedUnder = under !== underWas.current;
    bottomWas.current = place.bottom;
    underWas.current = under;
    if (!changedUnder || moved === 0) return;
    motion.shift.stopAnimation();
    motion.shift.setValue(moved);
    const pace = reduce ? paces.dissolve : under > 0 ? paces.settle : paces.travelOut;
    moveAt(motion.shift, 0, pace, useNativeDriver).start(({ finished }) => {
      if (finished && under === 0) setLingering(null);
    });
  }, [motion, place.bottom, under, reduce]);

  useEffect(() => {
    if (height === 0) return;
    motion.away.setValue(below);
  }, [motion, height, below]);

  useEffect(() => {
    if (height === 0) {
      if (shown.leaving) latest.current.onGone();
      return;
    }
    const pace = reduce ? paces.dissolve : down ? paces.travelOut : paces.settle;
    const off = down ? pulledOff.current : null;
    if (!down) pulledOff.current = null;
    const { below } = latest.current;
    const moving =
      off && !reduce && below > 0
        ? letGo(motion.in, 0, (-off.speed * 1000) / below, useNativeDriver, below)
        : moveAt(motion.in, down ? 0 : 1, pace, useNativeDriver);
    if (!off && (pull.held || pull.moving || pull.from !== 0)) {
      if (!reduce) pull.moveTo(0, pace);
      else if (!down) pull.restAt(0);
    }
    moving.start(({ finished }) => {
      if (finished && latest.current.shown.leaving) latest.current.onGone();
    });
    return () => moving.stop();
  }, [motion, pull, height, shown.leaving, down, reduce]);
  useEffect(() => () => pull.value.stopAnimation(), [pull]);

  const responder = useMemo(() => {
    const release = (time: number) => {
      const speed = pull.fingerSpeed(time);
      if (pull.letGo(time) === 0) return;
      pull.value.stopAnimation((at) => pull.restAt(at));
      pulledOff.current = { speed: Math.max(0, speed) };
      latest.current.shown.close();
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => pull.moving && !latest.current.down,
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        !latest.current.down && dy > pullAfterPoints && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: (event) => {
        const { dy, since } = fingerOf(event);
        pull.hold(1, dy, event.nativeEvent.timestamp, since);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (event) => pull.follow(fingerOf(event).dy, event.nativeEvent.timestamp),
      onPanResponderRelease: ({ nativeEvent }) => release(nativeEvent.timestamp),
      onPanResponderTerminate: ({ nativeEvent }) => release(nativeEvent.timestamp),
    });
  }, [pull]);

  const lowered = reduce
    ? motion.shift
    : Animated.add(Animated.multiply(Animated.subtract(1, motion.in), motion.away), motion.shift);
  const drawnUnder = held ?? lingering;
  const blocking = (dimmed || shown.besideCloses) && !down;
  const beside = blocking ? (
    <Pressable
      style={StyleSheet.absoluteFill}
      accessible={false}
      aria-hidden
      focusable={false}
      onPress={() => (shown.asking ? undefined : shown.close())}
    />
  ) : null;

  return (
    <View style={[StyleSheet.absoluteFill, blocking ? styles.blocking : styles.passing]}>
      {dimmed ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.dim,
            blocking ? null : styles.inert,
            { opacity: motion.in },
          ]}
        >
          {beside}
        </Animated.View>
      ) : (
        beside
      )}
      <Animated.View
        {...(pullable ? responder.panHandlers : null)}
        role="dialog"
        aria-label={shown.label}
        aria-modal={blocking}
        aria-hidden={down}
        onAccessibilityEscape={down ? undefined : shown.escape}
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
        style={[
          styles.placed,
          down ? styles.inert : null,
          {
            left: place.left,
            width: place.width,
            bottom: place.bottom,
            transform: [{ translateY: lowered }],
          },
          reduce ? { opacity: motion.in } : null,
        ]}
      >
        <Animated.View style={{ transform: [{ translateY: pull.value }] }}>
          <View
            style={[
              styles.sheet,
              shown.width === "capture" ? styles.capture : null,
              { maxHeight: place.maxHeight },
            ]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              style={styles.scroll}
              contentContainerStyle={styles.content}
            >
              {shown.content}
            </ScrollView>
          </View>
          {shown.above ? <View style={styles.above}>{shown.above}</View> : null}
          {drawnUnder ? (
            <View
              onLayout={({ nativeEvent }) => {
                if (held !== null) setUnderHeight(nativeEvent.layout.height);
              }}
              style={[
                styles.below,
                { left: -place.left, width: layerWidth, paddingBottom: footInset },
              ]}
            >
              {drawnUnder}
            </View>
          ) : null}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    ...clipped,
    pointerEvents: "box-none",
  },
  blocking: { pointerEvents: "auto" },
  passing: { pointerEvents: "box-none" },
  inert: { pointerEvents: "none" },
  dim: { backgroundColor: colours.dimmed },
  placed: { position: "absolute" },
  sheet: { ...sheet, ...clipped },
  capture: { borderRadius: radii.capture, boxShadow: boxShadow(depth.lifted) },
  above: { position: "absolute", left: 0, right: 0, bottom: "100%", pointerEvents: "box-none" },
  below: {
    position: "absolute",
    top: "100%",
    marginTop: spacing.small,
    backgroundColor: colours.page,
    boxShadow: boxShadow(depth.tray),
  },
  scroll: { flexGrow: 0 },
  content: { flexGrow: 0 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    paddingTop: spacing.large,
    paddingBottom: spacing.medium,
    paddingHorizontal: spacing.extraLarge,
    borderBottomColor: colours.margin,
    borderBottomWidth: lines.stroke,
  },
  headingText: { flex: 1 },
  close: { marginVertical: -spacing.medium, marginRight: -spacing.small },
  body: {
    gap: spacing.medium,
    paddingTop: spacing.medium,
    paddingBottom: spacing.large,
    paddingHorizontal: spacing.extraLarge,
  },
  alone: { gap: spacing.medium, paddingVertical: spacing.medium, paddingHorizontal: spacing.large },
});
