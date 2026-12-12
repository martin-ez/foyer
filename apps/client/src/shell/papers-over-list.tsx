import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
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
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { OutOfSight } from "../capture/landings";
import { moveAt, reducingMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { onSurface } from "../design/styles";
import { colours, holdToLift, letGoPoints, paces, pile, travelPace } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { type PaperPull, PaperPullContext } from "../page/paper-pull";
import { CaptureAside } from "./capture-place";
import { useCardHome } from "./card-home";
import { type CardPlace, cardAt, cardPlaces, pileOf } from "./pile-places";
import {
  OnTravellingPaper,
  useArrival,
  useArriving,
  usePaperTravel,
  usePileAway,
} from "./place-swipe";

type Layer<Paper> = {
  key: number;
  paper: Paper;
  drag: PaperDrag;
  shown: Animated.Value;
  offScreen: boolean;
  leaving: boolean;
  resting: boolean;
};

type Fan<Paper> =
  | { at: "closed" }
  | { at: "open" }
  | {
      at: "held";
      from: number;
      lifted: number | null;
      rising: Layer<Paper> | null;
      risesFrom: number;
    };

const SpreadOverContext = createContext<((share: number) => void) | null>(null);

/** Tells the papers over a phone's list how far the paper lying there has spread over the whole
 *  screen, `share`, from 0 to 1, which fades the pile out of the corner until it lies back. */
export function useSpreadOverPapers(share: number) {
  const tell = use(SpreadOverContext);
  useLayoutEffect(() => tell?.(share), [tell, share]);
  useLayoutEffect(() => () => tell?.(0), [tell]);
}

/** What a paper's card in the pile says: its name, and the line under it. */
export type CardWords = { name: string; line: string };

/** A phone's `list` with the paper `onDesk` over it and the other `papers` piled in the corner as
 *  `card`s, `cardWidth` wide. A tap lays a lone card or fans a pile, a hold lifts one to swipe up,
 *  a pan down from a paper's top puts it back, and a touch stops a paper on its way. */
export function PapersOverList<Paper extends string>({
  papers,
  home,
  onDesk,
  words,
  card,
  cardWidth = pile.card.width,
  list,
  paperView,
  onTake,
  onLay,
}: {
  /** The papers, in the order the pile holds them, front first. */
  papers: readonly Paper[];
  /** The paper that is the place's card, rising out of the pile on its way out to the cards. */
  home: Paper;
  onDesk: Paper | null;
  words: Readonly<Record<Paper, CardWords>>;
  card: (paper: Paper, width: number) => ReactNode;
  cardWidth?: number;
  list: ReactNode;
  paperView: (paper: Paper) => ReactNode;
  /** Hears that `paper` is leaving the pile, before it's laid over the list. */
  onTake?: (paper: Paper) => void;
  /** Lays `paper` over the list, sending the one there back to the pile, or puts it back. */
  onLay: (paper: Paper | null) => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const [desk] = useState(() => new Desk<Paper>(onDesk, redraw));
  desk.height = size.height;
  const [fan, setFanNow] = useState<Fan<Paper>>({ at: "closed" });
  const [spreadOver, setSpreadOver] = useState(0);
  const latestFan = useRef(fan);
  const setFan = useCallback((next: Fan<Paper>) => {
    latestFan.current = next;
    setFanNow(next);
  }, []);
  const latestLay = useRef(onLay);
  latestLay.current = onLay;
  const latestTake = useRef(onTake);
  latestTake.current = onTake;
  const sliding = useRef(false);
  const view = useRef<HostInstance>(null);
  const inWindow = useRef({ x: 0, y: 0 });

  const arrival = useArrival();
  const arriving = useArriving();
  const pileAway = usePileAway();
  const laysInPlace = arrival?.withPaper === true;
  useLayoutEffect(() => {
    if (laysInPlace) desk.lay(onDesk, true);
  }, [desk, onDesk, laysInPlace]);
  useEffect(() => desk.lay(onDesk), [desk, onDesk]);

  const lying = desk.layers.find((layer) => layer.paper === onDesk && !layer.leaving);
  const pull = useMemo<PaperPull | null>(() => {
    if (!lying) return null;
    return {
      hold: (dy, time, since) => desk.hold(lying, dy, time, since),
      follow: (dy, time) => lying.drag.follow(dy, time),
      letGo: (time) => {
        if (desk.letGo(lying, time) !== 0) latestLay.current(null);
      },
    };
  }, [desk, lying]);

  const catcher = useMemo(() => {
    let caught: Layer<Paper> | null = null;
    const letGo = ({ nativeEvent }: GestureResponderEvent) => {
      const layer = caught;
      caught = null;
      if (!layer) return;
      const lays = desk.letGo(layer, nativeEvent.timestamp) === 0;
      if (lays && layer.paper !== desk.onDesk) latestLay.current(layer.paper);
      else if (!lays && layer.paper === desk.onDesk) latestLay.current(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => desk.moving() !== null,
      onPanResponderGrant: (event) => {
        caught = desk.moving();
        const { dy, since } = fingerOf(event);
        if (caught) desk.hold(caught, dy, event.nativeEvent.timestamp, since);
      },
      onPanResponderMove: (event) =>
        caught?.drag.follow(fingerOf(event).dy, event.nativeEvent.timestamp),
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
      onPanResponderTerminationRequest: () => false,
    });
  }, [desk]);

  const rising = fan.at === "held" ? fan.rising : null;
  const inPile = pileOf(papers, onDesk, rising?.paper ?? null);
  const spreads = papers.length > 1;
  const fanned = fan.at !== "closed" && spreads;
  const lifted = fan.at === "held" ? fan.lifted : null;
  const places = cardPlaces(inPile.length, size.width, { fanned, lifted, cardWidth });
  const homeInPile = inPile.indexOf(home);
  const homeLies = homeInPile >= 0 ? "piled" : lying?.paper === home ? "open" : null;
  const homeCard = useCardHome(homeLies ?? "piled", {
    turn: homeLies === "piled" ? (places[homeInPile]?.turn ?? 0) : 0,
    on: homeLies !== null && fan.at === "closed",
  });
  const latestPile = useRef({ inPile, size, spreads, cardWidth });
  latestPile.current = { inPile, size, spreads, cardWidth };

  const hold = useMemo(() => {
    const swipe = (dx: number, dy: number, fingerY: number, time: number) => {
      const held = latestFan.current;
      if (held.at !== "held") return;
      const { inPile, size, spreads, cardWidth } = latestPile.current;
      const top = size.height - pile.fanned.lifted;
      if (held.rising) {
        held.rising.drag.follow(dy - held.risesFrom, time);
        return;
      }
      const lifted = cardAt(
        held.from + dx,
        cardPlaces(inPile.length, size.width, { fanned: spreads, cardWidth }),
      );
      const paper = lifted === null ? undefined : inPile[lifted];
      if (paper === undefined || fingerY - inWindow.current.y > size.height - pile.fanned.shows) {
        if (lifted !== held.lifted) setFan({ ...held, lifted });
        return;
      }
      latestTake.current?.(paper);
      const rising = desk.add(paper, top, size.height);
      desk.hold(rising, 0, time);
      setFan({ ...held, lifted, rising, risesFrom: dy });
    };
    const letGo = ({ nativeEvent }: GestureResponderEvent) => {
      const held = latestFan.current;
      setFan({ at: "closed" });
      if (held.at !== "held" || !held.rising) return;
      if (desk.letGo(held.rising, nativeEvent.timestamp) === 0) {
        latestLay.current(held.rising.paper);
      }
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => {
        sliding.current = latestFan.current.at === "held";
        return sliding.current;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (event, { moveY }) => {
        const { dx, dy } = fingerOf(event);
        swipe(dx, dy, moveY, event.nativeEvent.timestamp);
      },
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
    });
  }, [desk, setFan]);

  const lay = (paper: Paper) => {
    setFan({ at: "closed" });
    onTake?.(paper);
    onLay(paper);
  };
  const holdAt = (event: GestureResponderEvent) => {
    sliding.current = false;
    const from = event.nativeEvent.pageX - inWindow.current.x;
    const { inPile, size, spreads, cardWidth } = latestPile.current;
    const under = cardAt(
      from,
      cardPlaces(inPile.length, size.width, { fanned: spreads, cardWidth }),
    );
    setFan({ at: "held", from, lifted: under, rising: null, risesFrom: 0 });
  };
  const [alone] = inPile;
  const named = inPile.map((paper) => words[paper].name.toLowerCase());
  const pileLabel =
    !spreads && alone ? labelOf(words[alone]) : named.length > 0 ? sentence(named) : "";
  const listCovered = lying !== undefined;

  return (
    <View
      ref={view}
      style={styles.fill}
      {...catcher.panHandlers}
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
        <OutOfSight when={listCovered}>{list}</OutOfSight>
      </View>
      {desk.layers.map((layer) =>
        layer === rising ? null : (
          <PaperLayer
            key={layer.key}
            layerRef={layer === lying && layer.paper === home ? homeCard.ref : undefined}
            layer={layer}
            lying={layer === lying}
            pull={pull}
            onPutBack={() => onLay(null)}
          >
            <SpreadOverContext value={layer === lying ? setSpreadOver : null}>
              {paperView(layer.paper)}
            </SpreadOverContext>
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
      ) : fanned ? (
        <View style={styles.dimmed} pointerEvents="none" />
      ) : null}
      {inPile.length > 0 || fan.at === "held" ? (
        <View
          style={[
            styles.pile,
            pileArea(places),
            spreadOver > 0 ? { opacity: 1 - spreadOver } : null,
          ]}
          aria-hidden={spreadOver > 0}
          pointerEvents={spreadOver > 0 ? "none" : undefined}
          {...hold.panHandlers}
        >
          {inPile
            .map((paper, index) => ({ paper, index }))
            .sort((a, b) =>
              fanned ? Number(a.index === lifted) - Number(b.index === lifted) : b.index - a.index,
            )
            .map(({ paper, index }) => (
              <MovingCard
                key={paper}
                cardRef={paper === home ? homeCard.ref : undefined}
                away={paper === home && homeCard.away}
                place={places[index]}
                cardWidth={cardWidth}
                sunk={pileAway}
                rising={arriving}
              >
                {card(paper, places[index]?.width ?? cardWidth)}
              </MovingCard>
            ))}
          {fan.at === "open" ? (
            inPile.map((paper, index) => (
              <Pressable
                key={paper}
                accessibilityRole="button"
                accessibilityLabel={labelOf(words[paper])}
                style={[styles.hit, hitArea(places[index])]}
                onPress={() => lay(paper)}
              />
            ))
          ) : inPile.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pileLabel}
              accessibilityHint={
                spreads ? "Spreads them out to lay one over the list" : "Lays it over the list"
              }
              style={[styles.hit, pileArea(places)]}
              delayLongPress={holdToLift}
              onPress={() => {
                if (spreads) setFan({ at: "open" });
                else if (alone) lay(alone);
              }}
              onLongPress={holdAt}
              onPressOut={() => {
                if (latestFan.current.at === "held" && !sliding.current) setFan({ at: "closed" });
              }}
            />
          ) : null}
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

function PaperLayer<Paper>({
  layerRef,
  layer,
  lying,
  pull,
  onPutBack,
  children,
}: {
  layerRef?: (view: HostInstance | null) => void;
  layer: Layer<Paper>;
  lying: boolean;
  pull: PaperPull | null;
  onPutBack?: () => void;
  children: ReactNode;
}) {
  const travel = usePaperTravel(lying);
  return (
    <Animated.View
      ref={layerRef}
      style={[
        styles.paper,
        travel
          ? {
              opacity: Animated.multiply(layer.shown, travel.opacity),
              transform: [{ translateY: layer.drag.value }, { translateX: travel.translateX }],
              zIndex: travel.zIndex,
            }
          : { opacity: layer.shown, transform: [{ translateY: layer.drag.value }] },
      ]}
      aria-hidden={!lying}
      pointerEvents={lying ? undefined : "none"}
      onAccessibilityEscape={lying ? onPutBack : undefined}
      onLayout={travel?.onLayout}
    >
      <OnTravellingPaper value={true}>
        <PaperPullContext value={lying ? pull : null}>{children}</PaperPullContext>
      </OnTravellingPaper>
    </Animated.View>
  );
}

class Desk<Paper> {
  layers: Layer<Paper>[] = [];
  height = 0;
  onDesk: Paper | null;
  #keys = 0;
  readonly #redraw: () => void;

  constructor(onDesk: Paper | null, redraw: () => void) {
    this.#redraw = redraw;
    this.onDesk = onDesk;
    if (onDesk) this.add(onDesk, 0);
  }

  add(paper: Paper, y: number, from = y): Layer<Paper> {
    this.#keys += 1;
    const layer: Layer<Paper> = {
      key: this.#keys,
      paper,
      drag: new PaperDrag(
        y,
        {
          rests: () => [0, this.height],
          letGoAt: letGoPoints.pull,
          felt: true,
          onRest: (rest) => this.#rested(layer, rest),
        },
        from,
      ),
      shown: new Animated.Value(1),
      offScreen: y === this.height && y > 0,
      leaving: false,
      resting: y === 0,
    };
    this.layers = [...this.layers, layer];
    return layer;
  }

  /** Lays `onDesk` over the list, rising from the pile, or `inPlace` at once, as it travels in
   *  from the side with the place it belongs to, and puts the others back. */
  lay(onDesk: Paper | null, inPlace = false): void {
    this.onDesk = onDesk;
    for (const layer of this.layers) {
      if (layer.paper === onDesk && !(layer.leaving && this.#lies(onDesk))) {
        layer.leaving = false;
        if (!layer.resting && !layer.drag.held && layer.drag.heading !== 0) this.move(layer, 0);
      } else if (!layer.leaving) {
        this.putBack(layer);
      }
    }
    if (onDesk && !this.#lies(onDesk)) {
      if (inPlace) this.add(onDesk, 0);
      else this.move(this.add(onDesk, this.height), 0);
    }
    this.#redraw();
  }

  moving(): Layer<Paper> | null {
    return this.layers.findLast((layer) => layer.drag.moving) ?? null;
  }

  hold(layer: Layer<Paper>, moved: number, time: number, since = time): void {
    layer.offScreen = false;
    layer.shown.stopAnimation();
    layer.shown.setValue(1);
    layer.drag.hold(1, moved, time, since);
    if (layer.resting) {
      layer.resting = false;
      this.#redraw();
    }
  }

  letGo(layer: Layer<Paper>, time: number): number {
    const rest = layer.drag.letGo(time);
    layer.leaving = rest !== 0;
    return rest;
  }

  putBack(layer: Layer<Paper>): void {
    layer.leaving = true;
    this.move(layer, this.height);
  }

  move(layer: Layer<Paper>, to: number): void {
    layer.resting = false;
    const reduce = reducingMotion();
    const pace = travelPace(to === 0 ? "in" : "out", reduce);
    if (reduce && layer.leaving) {
      moveAt(layer.shown, 0, pace, false).start(({ finished }) => {
        if (finished) this.#rested(layer, to);
      });
      return;
    }
    if (reduce) {
      if (layer.offScreen) {
        layer.drag.restAt(to);
        layer.shown.setValue(0);
      }
      moveAt(layer.shown, 1, pace, false).start();
    } else {
      layer.shown.setValue(1);
    }
    layer.offScreen = false;
    layer.drag.moveTo(to, pace);
  }

  #rested(layer: Layer<Paper>, rest: number): void {
    if (rest !== 0 && layer.leaving) {
      this.layers = this.layers.filter((other) => other !== layer);
    } else if (rest === 0) {
      layer.resting = true;
    }
    this.#redraw();
  }

  #lies(paper: Paper | null): boolean {
    return this.layers.some((layer) => layer.paper === paper && !layer.leaving);
  }
}

function labelOf({ name, line }: CardWords): string {
  return `${name}, ${line}`;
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

function pileArea(places: readonly CardPlace[]) {
  const right = Math.max(0, ...places.map(({ left, width }) => left + width));
  const top = Math.max(0, ...places.map(({ shows }) => shows));
  return { left: 0, width: right, bottom: 0, height: top };
}

function MovingCard({
  cardRef,
  away,
  place,
  cardWidth,
  sunk,
  rising,
  children,
}: {
  cardRef?: (view: HostInstance | null) => void;
  away: boolean;
  place: CardPlace | undefined;
  cardWidth: number;
  /** Whether it has sunk out of sight below the view's foot, as its place goes. */
  sunk: boolean;
  /** Whether its view has just opened, before the card rises into the pile from out of sight. */
  rising: boolean;
  children: ReactNode;
}) {
  const target = place ?? { left: 0, width: cardWidth, shows: 0, turn: 0 };
  const [at] = useState(() => ({
    left: new Animated.Value(target.left),
    width: new Animated.Value(target.width),
    shows: new Animated.Value(0),
    turn: new Animated.Value(target.turn),
  }));
  const shows = sunk ? 0 : target.shows;
  useEffect(() => {
    const reduce = reducingMotion();
    const to = (value: Animated.Value, toValue: number) => {
      if (reduce) value.setValue(toValue);
      return moveAt(value, toValue, paces.settle, false);
    };
    if (rising) at.shows.setValue(0);
    const moving = Animated.parallel([
      to(at.left, target.left),
      to(at.width, target.width),
      ...(rising ? [] : [to(at.shows, shows)]),
      to(at.turn, target.turn),
    ]);
    moving.start();
    return () => moving.stop();
  }, [at, target.left, target.width, shows, target.turn, rising]);
  return (
    <>
      {cardRef ? (
        <View
          ref={cardRef}
          pointerEvents="none"
          style={[
            styles.card,
            styles.unseen,
            {
              left: target.left,
              width: target.width,
              bottom: target.shows - pile.card.height,
            },
          ]}
        />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.card,
          {
            opacity: away ? 0 : 1,
            left: at.left,
            width: at.width,
            bottom: rising ? -pile.card.height : Animated.subtract(at.shows, pile.card.height),
            transform: [
              {
                rotate: at.turn.interpolate({
                  inputRange: [-1, 1],
                  outputRange: ["-1deg", "1deg"],
                }),
              },
            ],
          },
        ]}
      >
        {children}
      </Animated.View>
    </>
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
  unseen: { opacity: 0 },
});
