import { router, useGlobalSearchParams } from "expo-router";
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
  type HostInstance,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import { RoundButton } from "../design/buttons";
import { letGo, moveAt, useReduceMotion } from "../design/motion";
import { useLayout } from "../design/styles";
import { boxShadow, colours, layers as layerLooks, travelPace } from "../design/tokens";
import type { Point, Size } from "../page/sheet-camera";
import { useHousehold } from "./household";
import { CoveredContext, KeptWhileHidden } from "./in-front";
import { grownFrom, layerPlace } from "./layer-place";
import {
  itemIn,
  type LayersParams,
  layersParams,
  openedFor,
  openIn,
  reopened,
  sameOpen,
} from "./layers-address";
import { pulledAway } from "./sheet-place";
import { useSheetsOverList } from "./sheets";

const useNativeDriver = Platform.OS !== "web";
const pullAfterPoints = 8;
const touchLasts = 1500;

/** What a layer in front of a view holds: a task's or an event's own page, or a space's notebook
 *  open at a note's first page. */
export type Opened =
  | { kind: "item"; itemId: string }
  | { kind: "notebook"; spaceId: string; noteId: string };

type Layer = { id: number; opened: Opened; from: Point | null; closing: boolean; atOnce: boolean };

type Layers = ReadonlyMap<string, readonly Layer[]>;

class LayersStore {
  #layers: Layers = new Map();
  #next = 1;
  #touch: { at: Point; time: number } | null = null;
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = () => this.#layers;

  touched(at: Point) {
    this.#touch = { at, time: Date.now() };
  }

  open(place: string, opened: Opened) {
    const touch = this.#touch && Date.now() - this.#touch.time < touchLasts ? this.#touch.at : null;
    this.#touch = null;
    const layer = { id: this.#next++, opened, from: touch, closing: false, atOnce: false };
    this.#set(place, [...(this.#layers.get(place) ?? []), layer]);
  }

  reopen(place: string, opened: readonly Opened[]) {
    const reopened = opened.map((each) => ({
      id: this.#next++,
      opened: each,
      from: null,
      closing: false,
      atOnce: true,
    }));
    this.#set(place, [...reopened, ...(this.#layers.get(place) ?? [])]);
  }

  close(place: string, id: number) {
    this.#set(
      place,
      (this.#layers.get(place) ?? []).map((layer) =>
        layer.id === id ? { ...layer, closing: true } : layer,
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

const LayerContext = createContext<{ close: () => void; handle: LayerHandle } | null>(null);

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
  const caughtUp = state.status === "up-to-date";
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
  useEffect(() => {
    if (!sameOpen(open, openIn(params))) router.setParams(layersParams(open));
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

/** Opens an item as a layer in front of the view in front, or on top of the layers already open
 *  there: a task or an event on its own page, and a note in its space's notebook. */
export function useOpenItem(): (itemId: string) => void {
  const store = useStore();
  const place = use(PlaceContext);
  const { state } = useHousehold();
  return (itemId) => {
    const item = state.items.get(itemId);
    if (item) store.open(place, openedFor(item));
  };
}

/** Opens the notebook of the space `spaceId` in front of the view that calls this, at the first
 *  page of the note `noteId`, such as one just made, which the view may not know yet. */
export function useOpenNotebook(): (spaceId: string, noteId: string) => void {
  const store = useStore();
  const place = use(PlaceContext);
  return (spaceId, noteId) => store.open(place, { kind: "notebook", spaceId, noteId });
}

/** Closes the layer that calls this, shrinking it back into what opened it. */
export function useCloseLayer(): () => void {
  return use(LayerContext)?.close ?? noClose;
}

/** What lets a layer be pulled down to close it on a phone, for the part of it that takes the
 *  pull, such as its head: nothing on a wide screen, or outside a layer. */
export function useLayerHandle(): LayerHandle {
  return use(LayerContext)?.handle ?? noHandle;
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
 *  another is in front. `content` draws what a layer holds, and `label` names it for screen
 *  readers. */
export function LayersInFront({
  content,
  label,
}: {
  content: (opened: Opened) => ReactNode;
  label: (opened: Opened) => string;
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
              onClose={(id) => store.close(place, id)}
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
  onClose,
  onGone,
}: {
  place: string;
  layers: readonly Layer[];
  content: (opened: Opened) => ReactNode;
  label: (opened: Opened) => string;
  onClose: (id: number) => void;
  onGone: (id: number) => void;
}) {
  const { wide } = useLayout();
  const stackRef = useRef<HostInstance>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const open = layers.filter(({ closing }) => !closing);
  const top = open.at(-1);
  const closeTop = () => {
    if (top) onClose(top.id);
  };
  const measured = () =>
    stackRef.current?.measureInWindow((x, y, width, height) => {
      setOffset({ x, y });
      setSize({ width, height });
    });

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
                view={size}
                wide={wide}
                from={layer.from && { x: layer.from.x - offset.x, y: layer.from.y - offset.y }}
                under={
                  index > 0
                    ? layerPlace({ view: size, wide, page: pageShape, depth: index - 1 }).page
                    : null
                }
                label={label(layer.opened)}
                onCloseTop={closeTop}
                onClose={() => onClose(layer.id)}
                onGone={() => onGone(layer.id)}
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

function OpenLayer({
  layer,
  depth,
  top,
  view,
  wide,
  from,
  under,
  label,
  onCloseTop,
  onClose,
  onGone,
  children,
}: {
  layer: Layer;
  depth: number;
  top: boolean;
  view: Size;
  wide: boolean;
  from: Point | null;
  under: { left: number; top: number; width: number; height: number } | null;
  label: string;
  onCloseTop: () => void;
  onClose: () => void;
  onGone: () => void;
  children: ReactNode;
}) {
  const place = layerPlace({ view, wide, page: pageShape, depth });
  const grown = grownFrom(place.page, from);
  const reduce = useReduceMotion();
  const [motion] = useState(() => ({
    open: new Animated.Value(layer.atOnce ? 1 : 0),
    pull: new Animated.Value(0),
  }));
  const latest = useRef({ onClose, onGone, height: place.page.height });
  latest.current = { onClose, onGone, height: place.page.height };
  const boxRef = useRef<HostInstance>(null);
  useSheetsOverList(boxRef, top);

  useEffect(() => {
    const pace = travelPace(layer.closing ? "out" : "in", reduce);
    const moving = moveAt(motion.open, layer.closing ? 0 : 1, pace, useNativeDriver);
    moving.start(({ finished }) => {
      if (finished && layer.closing) latest.current.onGone();
    });
    return () => moving.stop();
  }, [motion, layer.closing, reduce]);

  const pulled = useRef(false);
  const pull = useMemo(() => {
    const release = (dy: number, speed: number) => {
      setTimeout(() => {
        pulled.current = false;
      });
      if (pulledAway(dy, latest.current.height, speed)) latest.current.onClose();
      else letGo(motion.pull, 0, speed * 1000, useNativeDriver).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        dy > pullAfterPoints && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: () => {
        pulled.current = true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dy }) => motion.pull.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy, vy }) => release(dy, vy),
      onPanResponderTerminate: (_, { dy, vy }) => release(dy, vy),
    });
  }, [motion]);
  const context = useMemo(
    () => ({
      close: () => latest.current.onClose(),
      handle: wide ? noHandle : { props: pull.panHandlers, justPulled: () => pulled.current },
    }),
    [wide, pull],
  );

  const grow = reduce
    ? { transform: [{ translateY: motion.pull }], opacity: motion.open }
    : {
        transform: [
          {
            translateX: motion.open.interpolate({ inputRange: [0, 1], outputRange: [grown.x, 0] }),
          },
          {
            translateY: Animated.add(
              motion.open.interpolate({ inputRange: [0, 1], outputRange: [grown.y, 0] }),
              motion.pull,
            ),
          },
          { scale: motion.open.interpolate({ inputRange: [0, 1], outputRange: [grown.scale, 1] }) },
        ],
        opacity: motion.open.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
      };
  const closeAt = {
    transform: [{ translateY: motion.pull }],
    opacity: motion.open,
  };
  const shown = !layer.closing;

  return (
    <View style={styles.over} pointerEvents={shown ? "box-none" : "none"}>
      {under ? (
        <Animated.View
          style={[styles.at, under, styles.dimUnder, { opacity: motion.open }]}
          aria-hidden
        >
          <Pressable
            style={styles.fill}
            accessible={false}
            focusable={false}
            onPress={onCloseTop}
          />
        </Animated.View>
      ) : (
        <Animated.View style={[styles.over, styles.dim, { opacity: motion.open }]} aria-hidden>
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
        aria-hidden={!top || !shown}
        style={[styles.at, styles.page, place.page, grow]}
      >
        <View style={styles.inside}>
          <LayerContext value={context}>
            <CoveredContext value={!top}>{children}</CoveredContext>
          </LayerContext>
        </View>
      </Animated.View>
      {top ? (
        <Animated.View
          style={[styles.at, { left: place.close.x, top: place.close.y }, closeAt]}
          pointerEvents={shown ? "auto" : "none"}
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
  page: { backgroundColor: colours.page, boxShadow: boxShadow(layerLooks.shadow) },
  inside: { flex: 1, overflow: "hidden" },
});
