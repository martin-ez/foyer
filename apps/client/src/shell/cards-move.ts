import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, type HostInstance, PanResponder, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Place } from "../cards/card-contents";
import { samePlace } from "../cards/card-order";
import { moveAt, reducingMotion, useReduceMotion } from "../design/motion";
import { PaperDrag, type PaperDragOptions } from "../design/paper-drag";
import { useLayout } from "../design/styles";
import { cards, type LetGoPoint, letGoPoints, pile, travelPace } from "../design/tokens";
import { fingerOf } from "../design/touches";
import {
  type CardHome,
  type CardWay,
  cardWay,
  type Frame,
  middleFrame,
  titlePull,
} from "./card-frames";
import type { CardHomes, HomeView } from "./card-home";
import type { CardsHandle } from "./cards-handle";
import { placeHref } from "./places";

/** Where the views stand with all the cards: the view in front alone; `pulled` toward its card by
 *  a finger, or going back from there; `leaving` for the cards, or `entering` a card's view, on
 *  their own; or all the cards `shown`, the view gathered into its card. */
export type CardsStage =
  | { at: "view" }
  | { at: "pulled" | "leaving" | "shown"; from: Place }
  | { at: "entering"; from: Place; to: Place };

/** A place's card on its way between its paper on the desk and the row of cards. */
export type FlyingCard = { place: Place; way: CardWay };

/** Moves between the view in front, at `inFront`, and all the cards. The desk never moves: going
 *  out, the view's list slides down with the finger, fading, as its place's paper rises out of its
 *  pile, or closes into its cover where it lies open, and travels into the row, the other cards
 *  coming in beside it; going in, the list rises out of the card as the card goes back to its
 *  paper and the others leave. Gives the view's handle, how they look at each moment, the card on
 *  its way, the `catcher` of a touch that stops them, null while they dissolve, and what the cards
 *  and the papers ask. */
export function useCardsMove(inFront: Place) {
  const { wide, device } = useLayout();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [stage, setStage] = useState<CardsStage>({ at: "view" });
  const [card, setCard] = useState<Frame | null>(null);
  const [home, setHome] = useState<CardHome | null>(null);
  const [followed, setFollowed] = useState(false);
  const [others] = useState(() => new Animated.Value(1));
  const [onRest] = useState(() => (rest: number) => {
    setFollowed(false);
    if (rest === 1) {
      setStage((now) =>
        now.at === "leaving" || now.at === "pulled" ? { ...now, at: "shown" } : now,
      );
    } else {
      setStage({ at: "view" });
      setCard(null);
      setHome(null);
    }
  });
  const [drag] = useState(() => new PaperDrag(0, dragOptions(letGoPoints.pull, onRest)));
  const progress = drag.value;
  const dissolves = useReduceMotion() && !followed;
  const inRow = card ?? middleFrame(size, cards.front[device], cards.tallness);
  const pull = titlePull(size.height, inRow, letGoPoints.pull);
  const latest = useRef({ inFront, stage, pull, size });
  latest.current = { inFront, stage, pull, size };

  const goesOnAt = pull.letGoAt.goesOnAt;
  useEffect(() => {
    drag.options = dragOptions({ ...letGoPoints.pull, goesOnAt }, onRest);
  }, [drag, goesOnAt, onRest]);

  const paper = useRef<HostInstance>(null);
  const homesSaid = useRef(new Map<number, HomeView>());
  const [said, setSaid] = useState<HomeView | null>(null);
  const say = useCallback((id: number, home: HomeView | null) => {
    homesSaid.current.delete(id);
    if (home) homesSaid.current.set(id, home);
    setSaid([...homesSaid.current.values()].at(-1) ?? null);
  }, []);

  const moving = stage.at !== "view";
  useEffect(
    function measureWhereTheCardsPaperLies() {
      if (!moving || !said) return;
      const frame = requestAnimationFrame(() => {
        const relativeTo = paper.current;
        if (!relativeTo) return;
        said.view.measureLayout(
          relativeTo,
          (x, y, width, height) => {
            if (latest.current.stage.at === "view") return;
            setHome({ frame: { x, y, width, height }, lies: said.lies, turn: said.turn });
          },
          () => {},
        );
      });
      return () => cancelAnimationFrame(frame);
    },
    [moving, said],
  );

  const setFromCard = useCallback(
    (measured: Frame | null) => {
      const { stage, size } = latest.current;
      if (stage.at !== "pulled" && stage.at !== "leaving" && stage.at !== "shown") return;
      setCard(measured);
      if (measured) drag.regrip(titlePull(size.height, measured, letGoPoints.pull).distance);
    },
    [drag],
  );

  const handle = useMemo((): CardsHandle => {
    return {
      show: () => {
        const { stage, inFront } = latest.current;
        if (stage.at !== "view") return;
        others.setValue(1);
        setStage({ at: "leaving", from: inFront });
        drag.moveTo(1, travelPace("in", reducingMotion()));
      },
      hold: (dy, time, since) => {
        const { stage, inFront, pull } = latest.current;
        if (stage.at === "shown") return;
        setFollowed(true);
        others.stopAnimation();
        others.setValue(1);
        const from =
          stage.at === "view" ? inFront : stage.at === "entering" ? stage.to : stage.from;
        setStage({ at: "pulled", from });
        drag.hold(pull.distance, dy, time, since);
      },
      pull: (dy, time) => drag.follow(dy, time),
      letGo: (time) => {
        if (!drag.held) return;
        if (drag.letGo(time) === 1) {
          setStage((now) => (now.at === "pulled" ? { ...now, at: "leaving" } : now));
        }
      },
    };
  }, [drag, others]);

  const catcher = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drag.moving,
        onPanResponderGrant: (event) => {
          const { dy, since } = fingerOf(event);
          handle.hold(dy, event.nativeEvent.timestamp, since);
        },
        onPanResponderMove: (event) => handle.pull(fingerOf(event).dy, event.nativeEvent.timestamp),
        onPanResponderRelease: ({ nativeEvent }) => handle.letGo(nativeEvent.timestamp),
        onPanResponderTerminate: ({ nativeEvent }) => handle.letGo(nativeEvent.timestamp),
        onPanResponderTerminationRequest: () => false,
      }),
    [drag, handle],
  );

  const open = useCallback(
    (place: Place, from: Frame | null) => {
      const { stage, inFront } = latest.current;
      if (stage.at !== "shown") return;
      const reduce = reducingMotion();
      setCard(from);
      if (!samePlace(place, stage.from)) setHome(null);
      setStage({ at: "entering", from: stage.from, to: place });
      moveAt(others, 0, travelPace("out", reduce), false).start();
      if (!samePlace(place, inFront)) router.navigate(placeHref(place));
      drag.moveTo(0, travelPace("in", reduce));
    },
    [drag, others],
  );
  const openArchived = useCallback(
    (spaceId: string) => open({ kind: "space", spaceId }, null),
    [open],
  );
  const close = useCallback(() => {
    const { stage } = latest.current;
    if (stage.at === "shown") open(stage.from, card);
  }, [card, open]);

  const flyingPlace =
    stage.at === "entering"
      ? stage.to
      : stage.at === "pulled" || stage.at === "leaving"
        ? stage.from
        : null;
  const fallback = useMemo(
    (): CardHome => (wide ? openOn(size) : inPile(size, insets)),
    [wide, size, insets],
  );
  const flyingHome = home ?? (stage.at === "entering" ? fallback : null);
  const flying: FlyingCard | null =
    !dissolves && flyingPlace && flyingHome && size.width > 0
      ? { place: flyingPlace, way: cardWay(flyingHome, inRow, cards.tallness) }
      : null;

  const away = flying !== null;
  const homes = useMemo((): CardHomes => ({ say, away }), [say, away]);

  const { distance } = pull;
  const looks = useMemo(() => {
    const whole: ViewStyle = {
      position: "absolute",
      top: 0,
      left: 0,
      width: size.width,
      height: size.height,
    };
    const fading = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
    if (dissolves) {
      const view: Animated.WithAnimatedValue<ViewStyle> = { ...whole, opacity: fading };
      return { view, allCards: { opacity: progress }, arrival: null };
    }
    const arrival = progress.interpolate({
      inputRange: [goesOnAt / 2, goesOnAt],
      outputRange: [0, 1],
      extrapolate: "clamp",
    });
    const view: Animated.WithAnimatedValue<ViewStyle> = {
      ...whole,
      opacity: fading,
      transform: [{ translateY: Animated.multiply(progress, distance) }],
    };
    return { view, allCards: { opacity: Animated.multiply(arrival, others) }, arrival };
  }, [distance, goesOnAt, others, progress, size, dissolves]);

  return {
    stage,
    handle,
    catcher: dissolves ? null : catcher.panHandlers,
    looks,
    progress,
    flying,
    hidden: flying?.place ?? null,
    settled: stage.at === "shown",
    homes,
    paper,
    setSize,
    setFromCard,
    open,
    openArchived,
    close,
  };
}

function dragOptions(letGoAt: LetGoPoint, onRest?: (rest: number) => void): PaperDragOptions {
  return { rests: () => [0, 1], letGoAt, felt: true, onRest };
}

/** Where a phone's place's paper most likely lies before it has said so: the pile's front card in
 *  the corner of a view of `size`, inside the screen's `insets`. */
function inPile(
  size: { width: number; height: number },
  insets: { left: number; bottom: number },
): CardHome {
  const [front] = pile.slots;
  const shows = front?.shows ?? 0;
  return {
    frame: {
      x: insets.left + (front?.left ?? 0),
      y: size.height - insets.bottom - shows,
      width: pile.notebook.width,
      height: pile.card.height,
    },
    lies: "piled",
    turn: front?.turn ?? 0,
  };
}

/** Where a wide screen's place's paper lies before it has said so: open across the view. */
function openOn(size: { width: number; height: number }): CardHome {
  return { frame: { x: 0, y: 0, width: size.width, height: size.height }, lies: "open", turn: 0 };
}
