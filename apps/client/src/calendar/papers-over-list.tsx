import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  Animated,
  type GestureResponderEvent,
  type HostInstance,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { onSurface } from "../design/styles";
import { colours, pile } from "../design/tokens";
import { type PaperPull, PaperPullContext } from "../page/paper-pull";
import { CaptureAside } from "../shell/capture-place";
import { moveEasing, moveMilliseconds } from "../shell/cards-move";
import { pulledAway } from "../shell/sheet-place";
import { holdToLift } from "../tasks/row-gestures";
import { type CardPlace, cardAt, cardPlaces, type Paper, pileOf } from "./paper-pile";
import { PileCard, type PileFace, paperNames } from "./pile-card";

const useNativeDriver = Platform.OS !== "web";

/** A paper on the desk: lying over the list, or rising from the pile or going back to it, `y`
 *  points down from where it lies. */
type Layer = { key: number; paper: Paper; y: Animated.Value; leaving: boolean; resting: boolean };

/** How the pile lies: in the corner, fanned out by a tap, or fanned out under a finger holding it,
 *  `from` points in from the view's left, with the card under the finger `lifted`, and its paper
 *  `rising` once the finger takes it above the fan, `risesFrom` points down from where it held. */
type Fan =
  | { at: "closed" }
  | { at: "open" }
  | {
      at: "held";
      from: number;
      lifted: number | null;
      rising: Layer | null;
      risesFrom: number;
    };

/** A phone's `list` with the paper `onDesk` over it and the others in a pile in the corner, which
 *  a tap fans out to lay one, or a hold to swipe one up; panning a paper down from its top puts it
 *  back. Every move is animated, and follows the finger while one moves it. */
export function PapersOverList({
  onDesk,
  faces,
  list,
  paperView,
  onLay,
}: {
  onDesk: Paper | null;
  faces: Readonly<Record<Paper, PileFace>>;
  list: ReactNode;
  paperView: (paper: Paper) => ReactNode;
  /** Lays `paper` over the list, sending the one there back to the pile, or puts it back. */
  onLay: (paper: Paper | null) => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const [desk] = useState(() => new Desk(onDesk, redraw));
  desk.height = size.height;
  const [fan, setFanNow] = useState<Fan>({ at: "closed" });
  const latestFan = useRef(fan);
  const setFan = useCallback((next: Fan) => {
    latestFan.current = next;
    setFanNow(next);
  }, []);
  const latestLay = useRef(onLay);
  latestLay.current = onLay;
  const sliding = useRef(false);
  const view = useRef<HostInstance>(null);
  const inWindow = useRef({ x: 0, y: 0 });

  useEffect(() => desk.lay(onDesk), [desk, onDesk]);

  const lying = desk.layers.find((layer) => layer.paper === onDesk && !layer.leaving);
  const pull = useMemo<PaperPull | null>(() => {
    if (!lying) return null;
    return {
      move: (dy) => desk.follow(lying, Math.max(0, dy)),
      letGo: (dy, speed) => {
        if (pulledAway(dy, desk.height, speed)) latestLay.current(null);
        else desk.move(lying, 0);
      },
    };
  }, [desk, lying]);

  const rising = fan.at === "held" ? fan.rising : null;
  const inPile = pileOf(onDesk, rising?.paper ?? null);
  const fanned = fan.at !== "closed";
  const lifted = fan.at === "held" ? fan.lifted : null;
  const places = cardPlaces(inPile.length, size.width, fanned, lifted);
  const latestPile = useRef({ inPile, size });
  latestPile.current = { inPile, size };

  const hold = useMemo(() => {
    const swipe = (dx: number, dy: number, fingerY: number) => {
      const held = latestFan.current;
      if (held.at !== "held") return;
      const { inPile, size } = latestPile.current;
      const top = size.height - pile.fanned.lifted;
      if (held.rising) {
        desk.follow(held.rising, Math.max(0, top + dy - held.risesFrom));
        return;
      }
      const lifted = cardAt(held.from + dx, cardPlaces(inPile.length, size.width, true));
      const paper = lifted === null ? undefined : inPile[lifted];
      if (paper === undefined || fingerY - inWindow.current.y > size.height - pile.fanned.shows) {
        if (lifted !== held.lifted) setFan({ ...held, lifted });
        return;
      }
      setFan({ ...held, lifted, rising: desk.add(paper, top), risesFrom: dy });
    };
    const letGo = (dy: number, speed: number) => {
      const held = latestFan.current;
      setFan({ at: "closed" });
      if (held.at !== "held" || !held.rising) return;
      if (pulledAway(held.risesFrom - dy, desk.height, -speed)) {
        latestLay.current(held.rising.paper);
      } else {
        desk.putBack(held.rising);
      }
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => {
        sliding.current = latestFan.current.at === "held";
        return sliding.current;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx, dy, moveY }) => swipe(dx, dy, moveY),
      onPanResponderRelease: (_, { dy, vy }) => letGo(dy, vy),
      onPanResponderTerminate: () => letGo(0, 0),
    });
  }, [desk, setFan]);

  const lay = (paper: Paper) => {
    setFan({ at: "closed" });
    onLay(paper);
  };
  const holdAt = (event: GestureResponderEvent) => {
    sliding.current = false;
    const from = event.nativeEvent.pageX - inWindow.current.x;
    const { inPile, size } = latestPile.current;
    const under = cardAt(from, cardPlaces(inPile.length, size.width, true));
    setFan({ at: "held", from, lifted: under, rising: null, risesFrom: 0 });
  };
  const named = inPile.map((paper) => paperNames[paper].toLowerCase());
  const pileLabel = named.length > 0 ? sentence(named) : "";
  const listCovered = lying !== undefined;

  return (
    <View
      ref={view}
      style={styles.fill}
      onLayout={({ nativeEvent }) => {
        setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
        view.current?.measureInWindow((x, y) => {
          inWindow.current = { x, y };
        });
      }}
    >
      <View
        style={styles.fill}
        aria-hidden={listCovered}
        pointerEvents={listCovered ? "none" : undefined}
      >
        {list}
      </View>
      {desk.layers.map((layer) =>
        layer === rising ? null : (
          <PaperLayer
            key={layer.key}
            layer={layer}
            lying={layer === lying}
            pull={pull}
            onPutBack={() => onLay(null)}
          >
            {paperView(layer.paper)}
          </PaperLayer>
        ),
      )}
      <CaptureAside aside={fanned} />
      {fan.at === "open" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Put them back"
          style={styles.dimmed}
          onPress={() => setFan({ at: "closed" })}
        />
      ) : fan.at === "held" ? (
        <View style={styles.dimmed} pointerEvents="none" />
      ) : null}
      {inPile.length > 0 ? (
        <View style={[styles.pile, pileArea(places)]} {...hold.panHandlers}>
          {inPile
            .map((paper, index) => ({ paper, index }))
            .sort((a, b) =>
              fanned ? Number(a.index === lifted) - Number(b.index === lifted) : b.index - a.index,
            )
            .map(({ paper, index }) => (
              <MovingCard key={paper} place={places[index]}>
                <PileCard face={faces[paper]} width={places[index]?.width ?? pile.card.width} />
              </MovingCard>
            ))}
          {fan.at === "open" ? (
            inPile.map((paper, index) => (
              <Pressable
                key={paper}
                accessibilityRole="button"
                accessibilityLabel={`${paperNames[paper]}, ${faces[paper].line}`}
                style={[styles.hit, hitArea(places[index])]}
                onPress={() => lay(paper)}
              />
            ))
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pileLabel}
              accessibilityHint="Spreads them out to lay one over the list"
              style={[styles.hit, pileArea(places)]}
              delayLongPress={holdToLift}
              onPress={() => setFan({ at: "open" })}
              onLongPress={holdAt}
              onPressOut={() => {
                if (latestFan.current.at === "held" && !sliding.current) setFan({ at: "closed" });
              }}
            />
          )}
        </View>
      ) : null}
      {rising ? (
        <PaperLayer key={rising.key} layer={rising} lying={false} pull={null}>
          {paperView(rising.paper)}
        </PaperLayer>
      ) : null}
    </View>
  );
}

/** A paper on the desk, which takes touches and pulls while it lies over the list, and which
 *  VoiceOver's escape gesture puts back. */
function PaperLayer({
  layer,
  lying,
  pull,
  onPutBack,
  children,
}: {
  layer: Layer;
  lying: boolean;
  pull: PaperPull | null;
  onPutBack?: () => void;
  children: ReactNode;
}) {
  return (
    <Animated.View
      style={[styles.paper, { transform: [{ translateY: layer.y }] }]}
      aria-hidden={!lying}
      pointerEvents={lying ? undefined : "none"}
      onAccessibilityEscape={lying ? onPutBack : undefined}
    >
      <PaperPullContext value={lying ? pull : null}>{children}</PaperPullContext>
    </Animated.View>
  );
}

/** The papers on the desk, `height` points tall, each moving to where it lies or back to the
 *  pile, and gone once it's there. */
class Desk {
  layers: Layer[] = [];
  height = 0;
  #keys = 0;
  readonly #redraw: () => void;

  constructor(onDesk: Paper | null, redraw: () => void) {
    this.#redraw = redraw;
    if (onDesk) this.add(onDesk, 0);
  }

  /** Puts `paper` on the desk, `y` points down from where it lies. */
  add(paper: Paper, y: number): Layer {
    this.#keys += 1;
    const layer = {
      key: this.#keys,
      paper,
      y: new Animated.Value(y),
      leaving: false,
      resting: y === 0,
    };
    this.layers = [...this.layers, layer];
    return layer;
  }

  /** Lays `onDesk` over the list, from where it is or from the pile, and puts the others back. */
  lay(onDesk: Paper | null): void {
    for (const layer of this.layers) {
      if (layer.paper === onDesk && !(layer.leaving && this.#lies(onDesk))) {
        layer.leaving = false;
        if (!layer.resting) this.move(layer, 0);
      } else if (!layer.leaving) {
        this.putBack(layer);
      }
    }
    if (onDesk && !this.#lies(onDesk)) this.move(this.add(onDesk, this.height), 0);
    this.#redraw();
  }

  /** Moves `layer` to `y` points down from where it lies, under a finger. */
  follow(layer: Layer, y: number): void {
    if (layer.resting) {
      layer.resting = false;
      this.#redraw();
    }
    layer.y.setValue(y);
  }

  putBack(layer: Layer): void {
    layer.leaving = true;
    this.move(layer, this.height);
  }

  /** Moves `layer` to `to` points down from where it lies: to rest there, or into the pile. */
  move(layer: Layer, to: number): void {
    layer.resting = false;
    Animated.timing(layer.y, {
      toValue: to,
      duration: moveMilliseconds,
      easing: moveEasing,
      useNativeDriver,
    }).start(({ finished }) => {
      if (!finished) return;
      if (layer.leaving) this.layers = this.layers.filter((other) => other !== layer);
      else layer.resting = true;
      this.#redraw();
    });
  }

  #lies(paper: Paper): boolean {
    return this.layers.some((layer) => layer.paper === paper && !layer.leaving);
  }
}

function sentence(words: readonly string[]): string {
  const [first = "", ...rest] = words;
  const named = first.charAt(0).toUpperCase() + first.slice(1);
  if (rest.length === 0) return named;
  return `${[named, ...rest.slice(0, -1)].join(", ")} and ${rest.at(-1)}`;
}

function hitArea(place: CardPlace | undefined) {
  if (!place) return null;
  return { left: place.left, width: place.width, bottom: 0, height: place.shows };
}

/** The room the pile's cards take from the view's bottom-left corner, which takes their touches. */
function pileArea(places: readonly CardPlace[]) {
  const right = Math.max(...places.map(({ left, width }) => left + width));
  const top = Math.max(...places.map(({ shows }) => shows));
  return { left: 0, width: right, bottom: 0, height: top };
}

/** A card in the pile, moving to `place` whenever it changes. */
function MovingCard({ place, children }: { place: CardPlace | undefined; children: ReactNode }) {
  const target = place ?? { left: 0, width: pile.card.width, shows: 0, turn: 0 };
  const [at] = useState(() => ({
    left: new Animated.Value(target.left),
    width: new Animated.Value(target.width),
    shows: new Animated.Value(0),
    turn: new Animated.Value(target.turn),
  }));
  useEffect(() => {
    const to = (value: Animated.Value, toValue: number) =>
      Animated.timing(value, {
        toValue,
        duration: moveMilliseconds,
        easing: moveEasing,
        useNativeDriver: false,
      });
    const moving = Animated.parallel([
      to(at.left, target.left),
      to(at.width, target.width),
      to(at.shows, target.shows),
      to(at.turn, target.turn),
    ]);
    moving.start();
    return () => moving.stop();
  }, [at, target.left, target.width, target.shows, target.turn]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.card,
        {
          left: at.left,
          width: at.width,
          bottom: Animated.subtract(at.shows, pile.card.height),
          transform: [
            {
              rotate: at.turn.interpolate({ inputRange: [-1, 1], outputRange: ["-1deg", "1deg"] }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  paper: {
    ...onSurface,
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colours.surface,
  },
  dimmed: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colours.dimmed,
  },
  pile: { position: "absolute" },
  card: { position: "absolute", height: pile.card.height, transformOrigin: "50% 100%" },
  hit: { position: "absolute" },
});
