import { router, useGlobalSearchParams } from "expo-router";
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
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
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import { RoundButton } from "../design/buttons";
import { afterNextPaint, letGo, moveAt, useReduceMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { holdMoving, whenStill } from "../design/stillness";
import { clipped, useLayout } from "../design/styles";
import {
  boxShadow,
  colours,
  layers as layerLooks,
  letGoPoints,
  travelPace,
} from "../design/tokens";
import { fingerOf } from "../design/touches";
import type { Box } from "../page/beside-list";
import type { Point, Size } from "../page/sheet-camera";
import { useHousehold } from "./household";
import { CoveredContext, KeptWhileHidden } from "./in-front";
import { grownFrom, layerPlace, putAwayInto, shrinkingBack } from "./layer-place";
import {
  itemIn,
  type LayersParams,
  layersParams,
  openedFor,
  openIn,
  reopened,
  sameOpen,
} from "./layers-address";
import { useHoldsReload } from "./reload-holds";
import { useSheetsOverList } from "./sheets";

const pullAfterPoints = 8;
const touchLasts = 1500;

/** What a layer in front of a view holds: a task's or an event's document, where it `waits` for
 *  typing, if anywhere, a space's notebook open at a note's first page, or a note just captured, on
 *  its own first page, before it's put away into its notebook. */
export type Opened =
  | { kind: "item"; itemId: string; waits?: Waits }
  | { kind: "notebook"; spaceId: string; noteId: string }
  | { kind: "note"; spaceId: string; noteId: string };

/** Where an item's document waits for typing as it opens: in a new task line at its end, as when
 *  the capture opens what it just added, or in a new line of text right after the line or item
 *  `after`, or at its end when null, as when a task is opened to write in from a list. */
export type Waits =
  | { readonly kind: "task" }
  | { readonly kind: "text"; readonly after: string | null };

/** Where a layer is put away as it closes, rather than back into what opened it: into its notebook,
 *  or back into the capture button. */
export type PutAway = "notebook" | "button";

/** What a layer grows out of and shrinks back into: the box of the sticker that opened it, in the
 *  window's points, and `key`, which names that sticker while the layer is open. With `into`, it
 *  shrinks into that box instead as it closes, such as the row where a task just added landed. */
export type GrowsFrom = { box: Box; key: string; into?: Box | null };

type Layer = {
  id: number;
  opened: Opened;
  from: Box | Point | null;
  into: Box | null;
  to: Box | null;
  key: string | null;
  closing: boolean;
  atOnce: boolean;
};

type Layers = ReadonlyMap<string, readonly Layer[]>;

class LayersStore {
  #layers: Layers = new Map();
  #next = 1;
  #touch: { at: Point; time: number } | null = null;
  #grows: (GrowsFrom & { time: number }) | null = null;
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = () => this.#layers;

  touched(at: Point) {
    this.#touch = { at, time: Date.now() };
    this.#grows = null;
  }

  growFrom(from: GrowsFrom) {
    this.#grows = { ...from, time: Date.now() };
  }

  isOpenFrom = (key: string, closing: boolean) =>
    [...this.#layers.values()].some((layers) =>
      layers.some((layer) => layer.key === key && (closing || !layer.closing)),
    );

  open(place: string, opened: Opened) {
    const now = Date.now();
    const grows = this.#grows && now - this.#grows.time < touchLasts ? this.#grows : null;
    const touch = this.#touch && now - this.#touch.time < touchLasts ? this.#touch.at : null;
    this.#touch = null;
    this.#grows = null;
    const layer = {
      id: this.#next++,
      opened,
      from: grows?.box ?? touch,
      into: grows?.into ?? null,
      to: null,
      key: grows?.key ?? null,
      closing: false,
      atOnce: false,
    };
    this.#set(place, [...(this.#layers.get(place) ?? []), layer]);
  }

  reopen(place: string, opened: readonly Opened[]) {
    const reopened = opened.map((each) => ({
      id: this.#next++,
      opened: each,
      from: null,
      into: null,
      to: null,
      key: null,
      closing: false,
      atOnce: true,
    }));
    this.#set(place, [...reopened, ...(this.#layers.get(place) ?? [])]);
  }

  close(place: string, id: number, to: Box | null) {
    this.#set(
      place,
      (this.#layers.get(place) ?? []).map((layer) =>
        layer.id === id && !layer.closing ? { ...layer, closing: true, to } : layer,
      ),
    );
  }

  remove(place: string, id: number) {
    this.#set(
      place,
      (this.#layers.get(place) ?? []).filter((layer) => layer.id !== id),
    );
  }

  #set(place: string, layers: readonly Layer[]) {
    const next = new Map(this.#layers);
    if (layers.length === 0) next.delete(place);
    else next.set(place, layers);
    this.#layers = next;
    for (const listener of this.#listeners) listener();
  }
}

const StoreContext = createContext<LayersStore | null>(null);
const PlaceContext = createContext<string>("");
/** What pulls a layer down on a phone: the props of the part that takes the pull, and whether a
 *  pull has just ended, after which a tap on that part isn't one. */
export type LayerHandle = { props: ViewProps; justPulled: () => boolean };

type WhenClosing = (handler: () => PutAway | null) => () => void;

const LayerContext = createContext<{
  close: () => void;
  handle: LayerHandle;
  whenClosing: WhenClosing;
  below: Opened | null;
} | null>(null);

function useStore(): LayersStore {
  const store = use(StoreContext);
  if (!store) throw new Error("Layers need a LayersProvider around them.");
  return store;
}

/** Lets the views inside it open items as layers in front of them, each view's own: `inFront` is
 *  the address of the view in front, whose layers show and which names them, so that a reload
 *  opens them again. Touches inside are heard, so that a layer grows out of what was tapped. */
export function LayersProvider({ inFront, children }: { inFront: string; children: ReactNode }) {
  const [store] = useState(() => new LayersStore());
  useLayersInAddress(store, inFront);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const heard = (event: PointerEvent) => store.touched({ x: event.clientX, y: event.clientY });
    window.addEventListener("pointerdown", heard, true);
    return () => window.removeEventListener("pointerdown", heard, true);
  }, [store]);
  return (
    <StoreContext value={store}>
      <PlaceContext value={inFront}>{children}</PlaceContext>
    </StoreContext>
  );
}

function useLayersInAddress(store: LayersStore, inFront: string) {
  const params = useGlobalSearchParams<LayersParams>();
  const { state } = useHousehold();
  const all = useSyncExternalStore(store.subscribe, store.snapshot);
  const [waiting, setWaiting] = useState(() => {
    const ids = openIn(params);
    return ids.length > 0 ? { place: inFront, ids } : null;
  });
  const caughtUp = state.status === "up-to-date" || state.status === "frozen";
  useEffect(() => {
    if (!waiting || !caughtUp) return;
    store.reopen(waiting.place, reopened(waiting.ids, state.items));
    setWaiting(null);
  }, [store, waiting, caughtUp, state.items]);

  const open = [
    ...(waiting?.place === inFront ? waiting.ids : []),
    ...(all.get(inFront) ?? [])
      .filter(({ closing }) => !closing)
      .map(({ opened }) => itemIn(opened)),
  ];
  const written = sameOpen(open, openIn(params));
  useHoldsReload(
    waiting !== null || !written || [...all.values()].some((layers) => layers.length > 0),
  );
  useEffect(() => {
    if (written) return;
    return whenStill(() => router.setParams(layersParams(open)));
  });
}

/** What hears where a touch starts on the iPad, for the view around everything layers grow out
 *  of: on the web, the window hears it. */
export function useTouchesHeard(): ViewProps {
  const store = useStore();
  if (Platform.OS === "web") return {};
  return {
    onTouchStart: ({ nativeEvent }) =>
      store.touched({ x: nativeEvent.pageX, y: nativeEvent.pageY }),
  };
}

/** Says what the next layer opened grows out of, such as a sticker just tapped, rather than the
 *  last touch: called before opening it. Does nothing outside a `LayersProvider`. */
export function useGrowFrom(): (from: GrowsFrom) => void {
  const store = use(StoreContext);
  return (from) => store?.growFrom(from);
}

/** Whether a layer grown out of what `key` names is open, or still shrinking back into it unless
 *  `closing` is off. */
export function useOpenFrom(key: string, closing = true): boolean {
  const store = use(StoreContext);
  const subscribe = store?.subscribe ?? noSubscribe;
  const openFrom = () => store?.isOpenFrom(key, closing) ?? false;
  return useSyncExternalStore(subscribe, openFrom, openFrom);
}

const noSubscribe = () => () => {};

/** Opens an item as a layer in front of the view in front, or on top of the layers already open
 *  there: a task or an event as its document, which `waits` for typing where given, and a note in
 *  its space's notebook. */
export function useOpenItem(): (itemId: string, waits?: Waits) => void {
  const store = useStore();
  const place = use(PlaceContext);
  const { sync } = useHousehold();
  return (itemId, waits) => {
    const item = sync.getState().items.get(itemId);
    if (!item) return;
    const opened = openedFor(item);
    store.open(place, waits && opened.kind === "item" ? { ...opened, waits } : opened);
  };
}

/** Opens the notebook of the space `spaceId` in front of the view that calls this, at the first
 *  page of the note `noteId`, such as one just made, which the view may not know yet. */
export function useOpenNotebook(): (spaceId: string, noteId: string) => void {
  const store = useStore();
  const place = use(PlaceContext);
  return (spaceId, noteId) => store.open(place, { kind: "notebook", spaceId, noteId });
}

/** Opens a note just captured, `noteId` in the space `spaceId`, on its own first page in front of
 *  the view that calls this, covering it on a phone, until it's put away into its notebook. The
 *  note may not be made yet, as a notebook's fresh page isn't. */
export function useOpenCapturedNote(): (spaceId: string, noteId: string) => void {
  const store = useStore();
  const place = use(PlaceContext);
  return (spaceId, noteId) => store.open(place, { kind: "note", spaceId, noteId });
}

/** The address of the view the layer that calls this lies in front of, or outside a layer, of the
 *  view in front. */
export function useLayerPlace(): string {
  return use(PlaceContext);
}

/** Closes the layer that calls this, shrinking it back into what opened it. */
export function useCloseLayer(): () => void {
  return use(LayerContext)?.close ?? noClose;
}

/** What the layer under the one that calls this holds, or null for the first. */
export function useLayerBelow(): Opened | null {
  return use(LayerContext)?.below ?? null;
}

/** What lets a layer be pulled down to close it, for the part of it that takes the pull, such as
 *  its head: nothing outside a layer. */
export function useLayerHandle(): LayerHandle {
  return use(LayerContext)?.handle ?? noHandle;
}

/** Calls `handler` as the layer that calls this closes, however it's closed, to finish what's in
 *  it and say where it's put away: into its notebook, back into the capture button, or, with null,
 *  back into what opened it. Does nothing outside a layer. */
export function useWhenLayerCloses(handler: () => PutAway | null): void {
  const whenClosing = use(LayerContext)?.whenClosing;
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => whenClosing?.(() => latest.current()), [whenClosing]);
}

const noClose = () => {};
const noHandle: LayerHandle = { props: {}, justPulled: () => false };

/** Covers what's inside, the view, while `covered`, so that its page isn't the one the device is
 *  on and screen readers skip it. */
export function CoveredByLayers({ children }: { children: ReactNode }) {
  const store = useStore();
  const place = use(PlaceContext);
  const all = useSyncExternalStore(store.subscribe, store.snapshot);
  const covered = (all.get(place)?.length ?? 0) > 0;
  return (
    <CoveredContext value={covered}>
      <View style={styles.fill} aria-hidden={covered}>
        {children}
      </View>
    </CoveredContext>
  );
}

/** The layers opened in front of each view, laid over the view in front, each view's kept while
 *  another is in front. `content` draws what a layer holds, `label` names it for screen readers,
 *  and `document` says whether it's a task's or an event's document, which lies as one does. */
export function LayersInFront({
  content,
  label,
  document,
}: {
  content: (opened: Opened) => ReactNode;
  label: (opened: Opened) => string;
  document: (opened: Opened) => boolean;
}) {
  const store = useStore();
  const inFront = use(PlaceContext);
  const all = useSyncExternalStore(store.subscribe, store.snapshot);
  if (all.size === 0) return null;
  return (
    <View style={styles.over} pointerEvents="box-none">
      {[...all].map(([place, layers]) => (
        <View
          key={place}
          style={place === inFront ? styles.over : styles.away}
          pointerEvents="box-none"
        >
          <KeptWhileHidden shown={place === inFront} passing>
            <LayerStack
              place={place}
              layers={layers}
              content={content}
              label={label}
              document={document}
              onClose={(id, to) => store.close(place, id, to)}
              onGone={(id) => store.remove(place, id)}
            />
          </KeptWhileHidden>
        </View>
      ))}
    </View>
  );
}

function LayerStack({
  place,
  layers,
  content,
  label,
  document,
  onClose,
  onGone,
}: {
  place: string;
  layers: readonly Layer[];
  content: (opened: Opened) => ReactNode;
  label: (opened: Opened) => string;
  document: (opened: Opened) => boolean;
  onClose: (id: number, to: Box | null) => void;
  onGone: (id: number) => void;
}) {
  const { wide } = useLayout();
  const inFront = use(PlaceContext) === place;
  const stackRef = useRef<HostInstance>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [closing] = useState(() => new Map<number, () => PutAway | null>());
  const open = layers.filter(({ closing }) => !closing);
  const top = open.at(-1);
  const close = (id: number) => {
    const into = closing.get(id)?.() ?? null;
    onClose(id, into && size ? putAwayInto(size, wide, into) : null);
  };
  const closeTop = () => {
    if (top) close(top.id);
  };
  const measured = () =>
    stackRef.current?.measureInWindow((x, y, width, height) => {
      setOffset((was) => (was.x === x && was.y === y ? was : { x, y }));
      setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
    });
  const count = layers.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again as layers open and close
  useLayoutEffect(measured, [count]);

  return (
    <PlaceContext value={place}>
      <View ref={stackRef} style={styles.fill} pointerEvents="box-none" onLayout={measured}>
        {size
          ? layers.map((layer, index) => (
              <OpenLayer
                key={layer.id}
                layer={layer}
                depth={index}
                top={layer === top}
                inFront={inFront}
                view={size}
                wide={wide}
                from={inStack(shrinksInto(layer), offset)}
                below={layers[index - 1]?.opened ?? null}
                document={document(layer.opened)}
                under={
                  index > 0
                    ? layerPlace({
                        view: size,
                        wide,
                        page: pageShape,
                        depth: index - 1,
                        whole: coversView(layers[index - 1]),
                        document: below(layers, index, document),
                      }).page
                    : null
                }
                label={label(layer.opened)}
                whenClosing={(handler) => {
                  closing.set(layer.id, handler);
                  return () => {
                    if (closing.get(layer.id) === handler) closing.delete(layer.id);
                  };
                }}
                onCloseTop={closeTop}
                onClose={() => close(layer.id)}
                onGone={() => {
                  closing.delete(layer.id);
                  onGone(layer.id);
                }}
              >
                {content(layer.opened)}
              </OpenLayer>
            ))
          : null}
      </View>
    </PlaceContext>
  );
}

const pageShape = { width: 595.28, height: 841.89 };

function coversView(layer: Layer | undefined): boolean {
  return layer?.opened.kind === "note";
}

function below(
  layers: readonly Layer[],
  index: number,
  document: (opened: Opened) => boolean,
): boolean {
  const layer = layers[index - 1];
  return layer !== undefined && document(layer.opened);
}

function shrinksInto(layer: Layer): Box | Point | null {
  return layer.closing && layer.into ? layer.into : layer.from;
}

function inStack(from: Box | Point | null, offset: Point): Box | Point | null {
  if (from === null) return null;
  if ("width" in from) return { ...from, left: from.left - offset.x, top: from.top - offset.y };
  return { x: from.x - offset.x, y: from.y - offset.y };
}

function OpenLayer({
  layer,
  depth,
  top,
  inFront,
  view,
  wide,
  from,
  below,
  document,
  under,
  label,
  whenClosing,
  onCloseTop,
  onClose,
  onGone,
  children,
}: {
  layer: Layer;
  depth: number;
  top: boolean;
  inFront: boolean;
  view: Size;
  wide: boolean;
  from: Box | Point | null;
  below: Opened | null;
  document: boolean;
  under: { left: number; top: number; width: number; height: number } | null;
  label: string;
  whenClosing: WhenClosing;
  onCloseTop: () => void;
  onClose: () => void;
  onGone: () => void;
  children: ReactNode;
}) {
  const captured = coversView(layer);
  const place = layerPlace({ view, wide, page: pageShape, depth, whole: captured, document });
  const grown = grownFrom(place.page, layer.closing && layer.to ? layer.to : from);
  const reduce = useReduceMotion();
  const now = { onClose, onGone, height: place.page.height, closing: layer.closing, grown };
  const latest = useRef(now);
  latest.current = now;
  const letGoAt = useRef<{ pulled: number; speed: number } | null>(null);
  const [shown] = useState(() => new Animated.Value(layer.atOnce ? 1 : 0));
  const [pull] = useState(
    () =>
      new PaperDrag(0, {
        rests: () => [0, latest.current.height],
        letGoAt: letGoPoints.pull,
        felt: true,
      }),
  );
  const [painted, setPainted] = useState(layer.atOnce);
  const [grownIn, setGrownIn] = useState(false);
  const boxRef = useRef<HostInstance>(null);
  useSheetsOverList(boxRef, top && grownIn);
  const travelling = inFront && (layer.closing || !grownIn);
  useEffect(() => {
    if (travelling) return holdMoving();
  }, [travelling]);

  useEffect(() => {
    if (!painted && !layer.closing) return;
    const pulled = layer.closing && !reduce ? letGoAt.current : null;
    const back = pulled && shrinkingBack(latest.current.grown, pulled.pulled, pulled.speed);
    const moving = back
      ? letGo(shown, 0, -back.speed, false, Math.max(1, back.distance))
      : moveAt(
          shown,
          layer.closing ? 0 : 1,
          travelPace(layer.closing ? "out" : "in", reduce),
          false,
        );
    moving.start(({ finished }) => {
      if (!finished) return;
      if (layer.closing) latest.current.onGone();
      else setGrownIn(true);
    });
    return () => moving.stop();
  }, [shown, painted, layer.closing, reduce]);
  useEffect(() => () => pull.value.stopAnimation(), [pull]);

  const pulled = useRef(false);
  const pulling = useMemo(() => {
    const release = (time: number) => {
      setTimeout(() => {
        pulled.current = false;
      });
      const speed = pull.fingerSpeed(time);
      if (pull.letGo(time) === 0) return;
      pull.value.stopAnimation((at) => {
        pull.restAt(at);
        letGoAt.current = { pulled: at, speed };
      });
      latest.current.onClose();
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => pull.moving && !latest.current.closing,
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        !latest.current.closing && dy > pullAfterPoints && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: (event) => {
        pulled.current = true;
        const { dy, since } = fingerOf(event);
        pull.hold(1, dy, event.nativeEvent.timestamp, since);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (event) => pull.follow(fingerOf(event).dy, event.nativeEvent.timestamp),
      onPanResponderRelease: ({ nativeEvent }) => release(nativeEvent.timestamp),
      onPanResponderTerminate: ({ nativeEvent }) => release(nativeEvent.timestamp),
    });
  }, [pull]);
  const latestWhenClosing = useRef(whenClosing);
  latestWhenClosing.current = whenClosing;
  const context = useMemo(
    () => ({
      close: () => latest.current.onClose(),
      handle: { props: pulling.panHandlers, justPulled: () => pulled.current },
      whenClosing: (handler: () => PutAway | null) => latestWhenClosing.current(handler),
      below,
    }),
    [pulling, below],
  );

  const along = (start: number, end: number) =>
    shown.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
  const pulledDown = reduce ? pull.value : Animated.multiply(pull.value, shown);
  const grow = reduce
    ? { transform: [{ translateY: pulledDown }], opacity: shown }
    : {
        transformOrigin: "top left",
        transform: [
          { translateX: along(grown.x, 0) },
          { translateY: Animated.add(along(grown.y, 0), pulledDown) },
          { scale: along(grown.scale, 1) },
        ],
        opacity: shown.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
      };
  const cutAt = { height: reduce ? place.page.height : along(grown.height, place.page.height) };
  const closeAt = { transform: [{ translateY: pulledDown }], opacity: shown };
  const open = !layer.closing;
  const { left, top: pageTop, width, height } = place.page;

  return (
    <View style={styles.over} pointerEvents={open ? "box-none" : "none"}>
      {under ? (
        <Animated.View style={[styles.at, under, styles.dimUnder, { opacity: shown }]} aria-hidden>
          <Pressable
            style={styles.fill}
            accessible={false}
            focusable={false}
            onPress={onCloseTop}
          />
        </Animated.View>
      ) : (
        <Animated.View style={[styles.over, styles.dim, { opacity: shown }]} aria-hidden>
          <Pressable
            style={styles.fill}
            accessible={false}
            focusable={false}
            onPress={onCloseTop}
          />
        </Animated.View>
      )}
      <Animated.View
        ref={boxRef}
        role="dialog"
        aria-label={label}
        aria-modal={top}
        aria-hidden={!top || !open}
        pointerEvents="box-none"
        style={[styles.at, { left, top: pageTop, width, height }, grow]}
      >
        <Animated.View style={[styles.paper, cutAt]} pointerEvents="none" />
        <Animated.View style={[styles.cut, cutAt]}>
          <View
            style={{ width, height }}
            onLayout={() => {
              if (!painted) afterNextPaint(() => setPainted(true));
            }}
          >
            <LayerContext value={context}>
              <CoveredContext value={!top}>{children}</CoveredContext>
            </LayerContext>
          </View>
        </Animated.View>
      </Animated.View>
      {top && !captured && !document ? (
        <Animated.View
          style={[styles.at, { left: place.close.x, top: place.close.y }, closeAt]}
          pointerEvents={open ? "auto" : "none"}
        >
          <RoundButton label={`Close ${label}`} picture="close" look="paper" onPress={onClose} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  over: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  away: { display: "none" },
  at: { position: "absolute" },
  dim: { backgroundColor: colours.dimmed },
  dimUnder: { backgroundColor: colours.dimmedUnder },
  paper: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colours.page,
    boxShadow: boxShadow(layerLooks.shadow),
  },
  cut: { position: "absolute", top: 0, left: 0, right: 0, ...clipped },
});
