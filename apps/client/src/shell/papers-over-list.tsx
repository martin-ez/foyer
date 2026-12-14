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
import { restAfterLetGo } from "../design/letting-go";
import { moveAt, reducingMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { holdMoving } from "../design/stillness";
import { onSurface } from "../design/styles";
import {
  colours,
  holdToLift,
  letGoPoints,
  type Pace,
  paces,
  pile,
  travelPace,
} from "../design/tokens";
import { fingerOf } from "../design/touches";
import { type PaperPull, PaperPullContext } from "../page/paper-pull";
import { CaptureAside } from "./capture-place";
import { useCardHome } from "./card-home";
import {
  type CardBox,
  type CardPlace,
  cardAt,
  cardBox,
  cardPlaces,
  liftingPlaces,
  pileOf,
  titledPaper,
  towardsCard,
} from "./pile-places";
import {
  OnTravellingPaper,
  useArrival,
  useArriving,
  usePaperTravel,
  usePileAway,
} from "./place-swipe";
import { type TitleTurn, TitleTurnContext } from "./title-turn";

type Layer<Paper> = {
  key: number;
  paper: Paper;
  drag: PaperDrag;
  at: number;
  shown: Animated.Value;
  title: Animated.Value;
  titleHeld: Animated.AnimatedInterpolation<number>;
  card: CardBox;
  shrinksFrom: number | null;
  unseen: boolean;
  prepared: boolean;
  leaving: boolean;
  resting: boolean;
  pulled: boolean;
};

type Fan<Paper> =
  | { at: "closed" }
  | { at: "open" }
  | { at: "lifting"; paper: Paper; fanned: boolean }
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

/** A phone's `list` with the paper `onDesk` over it, under the view's title row, and the others
 *  piled in the corner as `card`s, `cardWidth` wide. A tap lays a lone card or fans a pile, a hold
 *  lifts one to swipe up, a pan down puts a paper back, and a touch stops one on its way. */
export function PapersOverList<Paper extends string>({
  papers,
  home,
  besideList,
  onDesk,
  words,
  card,
  cardWidth = pile.card.width,
  list,
  paperView,
  swaps = false,
  onTake,
  onLay,
}: {
  /** The papers, in the order the pile holds them, front first. */
  papers: readonly Paper[];
  /** The paper that is the place's card, rising out of the pile on its way out to the cards. */
  home: Paper;
  /** The paper that lies beside the list on a wide screen, such as a space's notebook, which goes
   *  into the pile as the window narrows to a phone's width with no paper laid. */
  besideList?: Paper;
  onDesk: Paper | null;
  words: Readonly<Record<Paper, CardWords>>;
  card: (paper: Paper, width: number) => ReactNode;
  cardWidth?: number;
  list: ReactNode;
  paperView: (paper: Paper) => ReactNode;
  /** Whether the paper `onDesk` takes the place of the one lying over the list at once, rather
   *  than rising out of the pile while that one goes back, as when two fingers gather one paper
   *  into another. */
  swaps?: boolean;
  /** Hears that `paper` is leaving the pile, before it's laid over the list. */
  onTake?: (paper: Paper) => void;
  /** Lays `paper` over the list, sending the one there back to the pile, or puts it back. */
  onLay: (paper: Paper | null) => void;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const arrival = useArrival();
  const narrowed = arrival?.relaid?.wasWide === true;
  const [desk] = useState(
    () => new Desk<Paper>(onDesk, redraw, narrowed && !onDesk ? (besideList ?? null) : null),
  );
  desk.height = size.height;
  desk.width = size.width;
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
  const lifting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const view = useRef<HostInstance>(null);
  const inWindow = useRef({ x: 0, y: 0 });

  const arriving = useArriving();
  const pileAway = usePileAway();
  const laysInPlace = arrival?.withPaper === true;
  useLayoutEffect(() => {
    if (laysInPlace) desk.lay(onDesk, true);
  }, [desk, onDesk, laysInPlace]);
  useLayoutEffect(() => {
    if (swaps) desk.swap(onDesk);
  }, [desk, onDesk, swaps]);
  const sized = size.width > 0 && size.height > 0;
  useLayoutEffect(() => {
    if (sized) desk.putAwayLeftFromWide();
  }, [desk, sized]);
  useEffect(() => desk.lay(onDesk), [desk, onDesk]);
  useEffect(
    () => () => {
      if (lifting.current) clearTimeout(lifting.current);
      desk.stop();
    },
    [desk],
  );

  const lying = desk.layers.find((layer) => layer.paper === onDesk && !layer.leaving);
  const pull = useMemo<PaperPull | null>(() => {
    if (!lying) return null;
    return {
      hold: (dy, time, since) => desk.hold(lying, dy, time, since),
      follow: (dy, time) => desk.follow(lying, dy, time),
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
      onPanResponderMove: (event) => {
        if (caught) desk.follow(caught, fingerOf(event).dy, event.nativeEvent.timestamp);
      },
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
      onPanResponderTerminationRequest: () => false,
    });
  }, [desk]);

  const rising = fan.at === "held" ? fan.rising : null;
  const inPile = pileOf(papers, onDesk, rising?.paper ?? null);
  const spreads = papers.length > 1;
  const fanned = (fan.at === "open" || fan.at === "held") && spreads;
  const lifted = fan.at === "held" ? fan.lifted : null;
  const liftingIndex = fan.at === "lifting" ? inPile.indexOf(fan.paper) : -1;
  const places = (
    fan.at === "lifting" && liftingIndex >= 0
      ? liftingPlaces(inPile.length, size.width, liftingIndex, {
          fanned: fan.fanned && spreads,
          cardWidth,
        })
      : cardPlaces(inPile.length, size.width, { fanned, lifted, cardWidth })
  ).map((place, index) => {
    const landing = desk.landing(inPile[index]);
    return landing ? placeOf(landing, size.height) : place;
  });
  const homeInPile = inPile.indexOf(home);
  const homeLies = homeInPile >= 0 ? "piled" : lying?.paper === home ? "open" : null;
  const homeCard = useCardHome(homeLies ?? "piled", {
    turn: homeLies === "piled" ? (places[homeInPile]?.turn ?? 0) : 0,
    on: homeLies !== null && fan.at === "closed",
  });
  const latestPile = useRef({ inPile, size, spreads, cardWidth });
  latestPile.current = { inPile, size, spreads, cardWidth };
  desk.place = (paper) => {
    const order = pileOf(papers, ...[onDesk, rising?.paper ?? null].filter((at) => at !== paper));
    const index = Math.max(0, order.indexOf(paper));
    const place = cardPlaces(order.length, size.width, { cardWidth })[index];
    return cardBox(place ?? { left: 0, width: cardWidth, shows: 0, turn: 0 }, size.height);
  };

  const hold = useMemo(() => {
    const swipe = (dx: number, dy: number, fingerY: number, time: number) => {
      const held = latestFan.current;
      if (held.at !== "held") return;
      const { inPile, size, spreads, cardWidth } = latestPile.current;
      if (held.rising) {
        desk.follow(held.rising, dy - held.risesFrom, time);
        return;
      }
      const fannedOut = cardPlaces(inPile.length, size.width, { fanned: spreads, cardWidth });
      const lifted = cardAt(held.from + dx, fannedOut);
      const paper = lifted === null ? undefined : inPile[lifted];
      if (paper === undefined || fingerY - inWindow.current.y > size.height - pile.fanned.shows) {
        if (lifted !== held.lifted) setFan({ ...held, lifted });
        return;
      }
      const place = cardPlaces(inPile.length, size.width, { fanned: spreads, lifted, cardWidth })[
        lifted ?? 0
      ];
      if (!place) return;
      latestTake.current?.(paper);
      const rising = desk.rise(paper, cardBox(place, size.height));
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

  const lay = (paper: Paper, from?: CardBox) => {
    setFan({ at: "closed" });
    if (from) desk.liftedTo(paper, from);
    onTake?.(paper);
    onLay(paper);
  };
  const lift = (paper: Paper) => {
    const index = inPile.indexOf(paper);
    const wasFanned = fan.at === "open" && spreads;
    if (reducingMotion() || index < 0) {
      lay(paper);
      return;
    }
    const place = liftingPlaces(inPile.length, size.width, index, {
      fanned: wasFanned,
      cardWidth,
    })[index];
    const from = place ? cardBox(place, size.height) : undefined;
    setFan({ at: "lifting", paper, fanned: wasFanned });
    if (from) desk.prepare(paper, from);
    if (lifting.current) clearTimeout(lifting.current);
    lifting.current = setTimeout(() => {
      lifting.current = null;
      if (latestFan.current.at !== "lifting") {
        desk.unprepare();
        return;
      }
      desk.reveal(paper);
      lay(paper, from);
    }, paces.touch.duration);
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
  const listTitle = useMemo<TitleTurn>(() => ({ shown: desk.listTitle, held: null }), [desk]);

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
        <TitleTurnContext value={listTitle}>
          <OutOfSight when={listCovered}>{list}</OutOfSight>
        </TitleTurnContext>
      </View>
      {desk.layers.map((layer) => (
        <PaperLayer
          key={layer.key}
          layerRef={layer === lying && layer.paper === home ? homeCard.ref : undefined}
          layer={layer}
          width={size.width}
          lying={layer === lying}
          above={layer === rising}
          pull={layer === rising ? null : pull}
          onPutBack={() => onLay(null)}
        >
          <SpreadOverContext value={layer === lying ? setSpreadOver : null}>
            {paperView(layer.paper)}
          </SpreadOverContext>
        </PaperLayer>
      ))}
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
              fanned
                ? Number(a.index === lifted) - Number(b.index === lifted)
                : liftingIndex >= 0
                  ? Number(a.index === liftingIndex) - Number(b.index === liftingIndex) ||
                    b.index - a.index
                  : b.index - a.index,
            )
            .map(({ paper, index }) => (
              <MovingCard
                key={paper}
                cardRef={paper === home ? homeCard.ref : undefined}
                away={(paper === home && homeCard.away) || desk.returning(paper)}
                place={places[index]}
                cardWidth={cardWidth}
                pace={index === liftingIndex ? paces.touch : paces.settle}
                fanned={fanned}
                order={index}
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
                onPress={() => lift(paper)}
              />
            ))
          ) : inPile.length > 0 && fan.at !== "lifting" ? (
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
                else if (alone) lift(alone);
              }}
              onLongPress={holdAt}
              onPressOut={() => {
                if (latestFan.current.at === "held" && !sliding.current) setFan({ at: "closed" });
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function PaperLayer<Paper>({
  layerRef,
  layer,
  width,
  lying,
  above = false,
  pull,
  onPutBack,
  children,
}: {
  layerRef?: (view: HostInstance | null) => void;
  layer: Layer<Paper>;
  width: number;
  lying: boolean;
  above?: boolean;
  pull: PaperPull | null;
  onPutBack?: () => void;
  children: ReactNode;
}) {
  const [titleBottom, setTitleBottom] = useState(0);
  const { drag, card, shrinksFrom, title, titleHeld } = layer;
  const towards = towardsCard(shrinksFrom, card, width);
  const from = towards?.from;
  const to = towards?.to;
  const scale = towards?.scale;
  const left = towards?.left;
  const transform = useMemo(() => {
    if (from === undefined || to === undefined || scale === undefined || left === undefined) {
      return [{ translateY: drag.value }];
    }
    const share = drag.value.interpolate({
      inputRange: [from, to],
      outputRange: [0, 1],
      extrapolate: "clamp",
    });
    return [
      { translateX: share.interpolate({ inputRange: [0, 1], outputRange: [0, left] }) },
      { translateY: drag.value },
      { scale: share.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) },
    ];
  }, [drag, from, to, scale, left]);
  const travel = usePaperTravel(lying);
  const heldAcross = travel?.moving?.heldAcross ?? null;
  const turn = useMemo<TitleTurn>(
    () => ({ shown: title, held: titleHeld, heldAcross, onBottom: setTitleBottom }),
    [title, titleHeld, heldAcross],
  );
  return (
    <Animated.View
      ref={layerRef}
      style={[
        styles.paper,
        above ? styles.above : null,
        travel?.moving
          ? {
              opacity: Animated.multiply(layer.shown, travel.moving.opacity),
              transform: [{ translateX: travel.moving.translateX }, ...transform],
              zIndex: travel.moving.zIndex,
            }
          : { opacity: layer.shown, transform },
      ]}
      aria-hidden={!lying}
      pointerEvents={lying ? undefined : "none"}
      onAccessibilityEscape={lying ? onPutBack : undefined}
      onLayout={travel?.onLayout}
    >
      <View style={[styles.sheet, { top: titleBottom }]} pointerEvents="none" />
      <OnTravellingPaper value={true}>
        <TitleTurnContext value={turn}>
          <PaperPullContext value={lying ? pull : null}>{children}</PaperPullContext>
        </TitleTurnContext>
      </OnTravellingPaper>
    </Animated.View>
  );
}

class Desk<Paper> {
  layers: Layer<Paper>[] = [];
  height = 0;
  width = 0;
  onDesk: Paper | null;
  readonly listTitle: Animated.Value;
  place: (paper: Paper) => CardBox = () => ({ left: 0, top: this.height, width: this.width });
  #keys = 0;
  #leftFromWide: Layer<Paper> | null = null;
  #lifted: { paper: Paper; card: CardBox } | null = null;
  #titled: Layer<Paper> | null = null;
  #turning: Animated.CompositeAnimation | null = null;
  readonly #redraw: () => void;

  constructor(onDesk: Paper | null, redraw: () => void, leftFromWide: Paper | null = null) {
    this.#redraw = redraw;
    this.onDesk = onDesk;
    this.listTitle = new Animated.Value(onDesk ? 0 : 1);
    if (onDesk) {
      const layer = this.#newLayer(onDesk, { left: 0, top: 0, width: 0 }, 0, null);
      layer.title.setValue(1);
      this.#titled = layer;
    } else if (leftFromWide) {
      this.#leftFromWide = this.#newLayer(leftFromWide, { left: 0, top: 0, width: 0 }, 0, null);
    }
  }

  putAwayLeftFromWide(): void {
    const laid = this.#leftFromWide;
    this.#leftFromWide = null;
    if (!laid || laid.leaving) return;
    this.putBack(laid);
    this.#retitle();
    this.#redraw();
  }

  liftedTo(paper: Paper, card: CardBox): void {
    this.#lifted = { paper, card };
  }

  rise(paper: Paper, card: CardBox): Layer<Paper> {
    const layer = this.#newLayer(paper, card, card.top, 0);
    this.#redraw();
    return layer;
  }

  returning(paper: Paper): boolean {
    return this.layers.some((layer) => layer.paper === paper && layer.leaving);
  }

  landing(paper: Paper | undefined): CardBox | null {
    return this.layers.find((layer) => layer.paper === paper && layer.leaving)?.card ?? null;
  }

  swap(onDesk: Paper | null): void {
    if (!onDesk || this.#lies(onDesk)) return;
    for (const layer of this.layers) {
      layer.drag.restAt(layer.at);
      layer.drag.value.removeAllListeners();
    }
    this.layers = [];
    this.#leftFromWide = null;
    this.onDesk = onDesk;
    this.#lieTitled(onDesk);
    this.#redraw();
  }

  lay(onDesk: Paper | null, inPlace = false): void {
    this.onDesk = onDesk;
    this.#dropPrepared(onDesk);
    for (const layer of this.layers) {
      if (layer.paper === onDesk && !(layer.leaving && this.#lies(onDesk))) {
        layer.prepared = false;
        layer.leaving = false;
        if (!layer.resting && !layer.drag.held && layer.drag.heading !== 0) this.move(layer, 0);
      } else if (!layer.leaving && layer !== this.#leftFromWide) {
        this.putBack(layer);
      }
    }
    if (onDesk && inPlace && !this.#lies(onDesk)) {
      this.#lieTitled(onDesk);
    } else if (onDesk && !this.#lies(onDesk)) {
      const lifted = this.#lifted?.paper === onDesk ? this.#lifted.card : this.place(onDesk);
      const layer = this.#newLayer(onDesk, lifted, lifted.top, 0);
      layer.unseen = true;
      this.move(layer, 0);
    }
    this.#lifted = null;
    this.#retitle();
    this.#redraw();
  }

  /** Draws `paper` out of sight at `card`, where its card lifts to, so that laying it a moment
   *  later only moves it, the work of drawing it done before the move starts. */
  prepare(paper: Paper, card: CardBox): void {
    this.#dropPrepared(null);
    if (this.returning(paper)) return;
    const layer = this.#newLayer(paper, card, card.top, 0);
    layer.shown.setValue(0);
    layer.unseen = true;
    layer.prepared = true;
    this.#redraw();
  }

  /** Shows the paper drawn for `paper`'s lift, under its card, which has lifted over it. */
  reveal(paper: Paper): void {
    for (const layer of this.layers) {
      if (layer.prepared && layer.paper === paper) layer.shown.setValue(1);
    }
  }

  /** Drops the paper drawn for a lift that didn't lay it. */
  unprepare(): void {
    if (this.#dropPrepared(null)) this.#redraw();
  }

  moving(): Layer<Paper> | null {
    return this.layers.findLast((layer) => layer.drag.moving) ?? null;
  }

  hold(layer: Layer<Paper>, moved: number, time: number, since = time): void {
    layer.unseen = false;
    layer.shown.stopAnimation();
    layer.shown.setValue(1);
    layer.pulled = layer.resting;
    if (layer.resting) {
      layer.card = this.place(layer.paper);
      layer.shrinksFrom = null;
    }
    layer.drag.hold(1, moved, time, since);
    layer.resting = false;
    this.#retitle();
    this.#redraw();
  }

  follow(layer: Layer<Paper>, moved: number, time: number): void {
    layer.drag.follow(moved, time);
    if (layer.pulled) this.#retitle();
  }

  letGo(layer: Layer<Paper>, time: number): number {
    const at = layer.drag.heldAt ?? layer.at;
    const rest = layer.drag.letGo(time);
    layer.leaving = rest !== 0;
    layer.pulled = false;
    if (layer.leaving && reducingMotion()) moveAt(layer.shown, 0, paces.dissolve, false).start();
    else if (layer.leaving) this.#shrinkFrom(layer, at);
    this.#retitle();
    this.#redraw();
    return rest;
  }

  putBack(layer: Layer<Paper>): void {
    layer.leaving = true;
    layer.pulled = false;
    if (layer.resting) layer.card = this.place(layer.paper);
    this.#shrinkFrom(layer, layer.at);
    this.move(layer, layer.card.top);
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
      if (layer.unseen) {
        layer.drag.restAt(to);
        layer.shown.setValue(0);
      }
      moveAt(layer.shown, 1, pace, false).start();
    } else {
      layer.shown.setValue(1);
    }
    layer.unseen = false;
    layer.drag.moveTo(to, pace);
  }

  stop(): void {
    this.#turning?.stop();
    for (const layer of this.layers) layer.drag.value.removeAllListeners();
  }

  #newLayer(paper: Paper, card: CardBox, at: number, shrinksFrom: number | null): Layer<Paper> {
    this.#keys += 1;
    const drag = new PaperDrag(at, {
      rests: () => [0, layer.card.top],
      letGoAt: letGoPoints.pull,
      felt: true,
      onRest: (rest) => this.#rested(layer, rest),
    });
    const layer: Layer<Paper> = {
      key: this.#keys,
      paper,
      drag,
      at,
      shown: new Animated.Value(1),
      title: new Animated.Value(0),
      titleHeld: drag.value.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }),
      card,
      shrinksFrom,
      unseen: false,
      prepared: false,
      leaving: false,
      resting: at === 0,
      pulled: false,
    };
    drag.value.addListener(({ value }) => {
      layer.at = value;
    });
    this.layers = [...this.layers, layer];
    return layer;
  }

  #lieTitled(paper: Paper): void {
    const layer = this.#newLayer(paper, this.place(paper), 0, null);
    this.#turning?.stop();
    this.#turning = null;
    for (const title of [this.listTitle, ...this.layers.map((other) => other.title)]) {
      title.setValue(title === layer.title ? 1 : 0);
    }
    this.#titled = layer;
  }

  #shrinkFrom(layer: Layer<Paper>, at: number): void {
    const from = Math.min(layer.shrinksFrom ?? at, at);
    layer.shrinksFrom = from < layer.card.top ? from : null;
  }

  #rested(layer: Layer<Paper>, rest: number): void {
    if (rest !== 0 && layer.leaving) {
      layer.drag.value.removeAllListeners();
      this.layers = this.layers.filter((other) => other !== layer);
    } else if (rest === 0) {
      layer.resting = true;
      layer.shrinksFrom = null;
      layer.card = this.place(layer.paper);
    }
    this.#retitle();
    this.#redraw();
  }

  #dropPrepared(kept: Paper | null): boolean {
    const dropped = this.layers.filter((layer) => layer.prepared && layer.paper !== kept);
    for (const layer of dropped) layer.drag.value.removeAllListeners();
    this.layers = this.layers.filter((layer) => !dropped.includes(layer));
    return dropped.length > 0;
  }

  #lies(paper: Paper | null): boolean {
    return this.layers.some((layer) => layer.paper === paper && !layer.leaving);
  }

  #wouldLie(layer: Layer<Paper>): boolean {
    const at = layer.drag.heldAt;
    if (at === null) return layer.resting;
    return restAfterLetGo([0, layer.card.top], layer.drag.from, at, 0, letGoPoints.pull) === 0;
  }

  #retitle(): void {
    const index = titledPaper(
      this.layers.map((layer) => ({
        leaving: layer.leaving,
        resting: layer.resting,
        pulled: layer.pulled,
        held: layer.drag.held,
        wouldLie: layer.pulled && this.#wouldLie(layer),
      })),
    );
    const titled = index === null ? null : (this.layers[index] ?? null);
    if (titled === this.#titled) return;
    this.#titled = titled;
    this.#turning?.stop();
    const shown = titled?.title ?? this.listTitle;
    const going = [this.listTitle, ...this.layers.map((layer) => layer.title)]
      .filter((title) => title !== shown && whereNow(title) > 0)
      .map((title) => moveAt(title, 0, paces.titleOut, false));
    const coming = moveAt(shown, 1, paces.titleIn, false);
    const turning =
      going.length > 0 ? Animated.sequence([Animated.parallel(going), coming]) : coming;
    this.#turning = turning;
    const stillAgain = holdMoving();
    turning.start(({ finished }) => {
      stillAgain();
      if (finished && this.#turning === turning) this.#turning = null;
    });
  }
}

function whereNow(value: Animated.Value): number {
  let now = 0;
  value.stopAnimation((at) => {
    now = at;
  });
  return now;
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

function placeOf(box: CardBox, height: number): CardPlace {
  return { left: box.left, width: box.width, shows: height - box.top, turn: 0 };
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
  pace,
  fanned,
  order,
  sunk,
  rising,
  children,
}: {
  cardRef?: (view: HostInstance | null) => void;
  away: boolean;
  place: CardPlace | undefined;
  cardWidth: number;
  pace: Pace;
  fanned: boolean;
  order: number;
  sunk: boolean;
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
  const wasFanned = useRef(fanned);
  const latest = useRef({ pace, order });
  latest.current = { pace, order };
  const shows = sunk ? 0 : target.shows;
  useEffect(() => {
    const reduce = reducingMotion();
    const fansOut = fanned && !wasFanned.current;
    wasFanned.current = fanned;
    const delay = fansOut && !reduce ? latest.current.order * pile.fanned.apart : 0;
    const to = (value: Animated.Value, toValue: number) => {
      if (reduce) value.setValue(toValue);
      return moveAt(value, toValue, latest.current.pace, false);
    };
    if (rising) at.shows.setValue(0);
    const moves = Animated.parallel([
      to(at.left, target.left),
      to(at.width, target.width),
      ...(rising ? [] : [to(at.shows, shows)]),
      to(at.turn, target.turn),
    ]);
    const moving = delay > 0 ? Animated.sequence([Animated.delay(delay), moves]) : moves;
    moving.start();
    return () => moving.stop();
  }, [at, target.left, target.width, shows, target.turn, fanned, rising]);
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
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    transformOrigin: "0% 0%",
  },
  sheet: {
    ...onSurface,
    position: "absolute",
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
  above: { zIndex: 1 },
  pile: { position: "absolute" },
  card: { position: "absolute", height: pile.card.height, transformOrigin: "50% 100%" },
  hit: { position: "absolute" },
  unseen: { opacity: 0 },
});
