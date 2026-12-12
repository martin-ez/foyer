import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, type HostInstance, PanResponder, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Place } from "../cards/card-contents";
import { samePlace } from "../cards/card-order";
import { feel, moveAt, reducingMotion, useReduceMotion } from "../design/motion";
import { PaperDrag, type PaperDragOptions } from "../design/paper-drag";
import { useLayout } from "../design/styles";
import { cards, type LetGoPoint, letGoPoints, paces, pile, travelPace } from "../design/tokens";
import { fingerOf } from "../design/touches";
import {
  type CardHome,
  type CardWay,
  cardWay,
  type Frame,
  middleFrame,
  titleLetsGoAfter,
  titlePull,
} from "./card-frames";
import type { CardHomes, HomeView } from "./card-home";
import { type CardsHandle, HeldRow } from "./cards-handle";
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

/** Moves between the view in front, at `inFront`, and all the cards: its list slides with a pull
 *  as its place's paper travels between the desk and the row. Gives the view's handle, the looks,
 *  the card on its way, and the `catcher` of a touch that stops them, null while they dissolve. */
export function useCardsMove(inFront: Place) {
  const { wide, device } = useLayout();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [stage, setStage] = useState<CardsStage>({ at: "view" });
  const [card, setCard] = useState<Frame | null>(null);
  const [home, setHome] = useState<CardHome | null>(null);
  const [followed, setFollowed] = useState(false);
  const [others] = useState(() => new Animated.Value(1));
  const [heldRow] = useState(() => new HeldRow());
  const gripped = useRef<{ above: boolean; line: number } | null>(null);
  const waitingToOpen = useRef<{ place: Place; from: Frame | null } | null>(null);
  const landing = useRef(false);
  const [onRest] = useState(() => (rest: number) => {
    setFollowed(false);
    if (rest === 1) {
      setStage((now) =>
        now.at === "leaving" || now.at === "pulled" ? { ...now, at: "shown" } : now,
      );
    } else {
      if (landing.current) feel("land");
      landing.current = false;
      setStage({ at: "view" });
      setCard(null);
      setHome(null);
    }
  });
  const [drag] = useState(() => new PaperDrag(0, dragOptions(letGoPoints.pull, onRest)));
  const progress = drag.value;
  const dissolves = useReduceMotion() && !followed;
  const inRow = card ?? middleFrame(size, cards.front[device], cards.tallness);
  const after = titleLetsGoAfter(size.height, wide);
  const pull = titlePull(after, inRow, letGoPoints.pull);
  const latest = useRef({ inFront, stage, pull, after });
  latest.current = { inFront, stage, pull, after };

  const goesOnAt = pull.letGoAt.goesOnAt;
  const { distance } = pull;
  useEffect(() => {
    drag.options = dragOptions({ ...letGoPoints.pull, goesOnAt }, onRest, distance);
  }, [drag, goesOnAt, onRest, distance]);

  const paper = useRef<HostInstance>(null);
  const homesSaid = useRef(new Map<number, HomeView>());
  const [measureHome] = useState(() => () => {
    const said = [...homesSaid.current.values()].at(-1);
    const relativeTo = paper.current;
    if (!said || !relativeTo) return;
    said.view.measureLayout(
      relativeTo,
      (x, y, width, height) => {
        if (latest.current.stage.at === "view") return;
        setHome({ frame: { x, y, width, height }, lies: said.lies, turn: said.turn });
      },
      () => {},
    );
  });
  const say = useCallback(
    (id: number, home: HomeView | null) => {
      homesSaid.current.delete(id);
      if (home) homesSaid.current.set(id, home);
      if (latest.current.stage.at !== "view") requestAnimationFrame(measureHome);
    },
    [measureHome],
  );

  const moving = stage.at !== "view";
  useEffect(
    function measureWhereTheCardsPaperLies() {
      if (!moving) return;
      const frame = requestAnimationFrame(measureHome);
      return () => cancelAnimationFrame(frame);
    },
    [moving, measureHome],
  );

  const setFromCard = useCallback(
    (measured: Frame | null) => {
      const { stage, after } = latest.current;
      if (stage.at !== "pulled" && stage.at !== "leaving" && stage.at !== "shown") return;
      setCard(measured);
      if (measured) drag.regrip(titlePull(after, measured, letGoPoints.pull).distance);
    },
    [drag],
  );

  const enter = useCallback(
    (from: Place, place: Place, card: Frame | null) => {
      const reduce = reducingMotion();
      setCard(card);
      if (!samePlace(place, from)) setHome(null);
      setStage({ at: "entering", from, to: place });
      moveAt(others, 0, travelPace("out", reduce), false).start();
      if (!samePlace(place, latest.current.inFront)) router.navigate(placeHref(place));
      drag.moveTo(0, travelPace("in", reduce));
    },
    [drag, others],
  );

  const open = useCallback(
    (place: Place, from: Frame | null) => {
      const { stage } = latest.current;
      if ((stage.at === "pulled" || stage.at === "leaving") && drag.heading === 1) {
        waitingToOpen.current = { place, from };
        return;
      }
      if (stage.at !== "shown") return;
      enter(stage.from, place, from);
    },
    [drag, enter],
  );

  useEffect(
    function openWhatWasChosenWhileTheCardsWereLaidOut() {
      if (stage.at !== "shown") return;
      const waiting = waitingToOpen.current;
      waitingToOpen.current = null;
      if (waiting) enter(stage.from, waiting.place, waiting.from);
    },
    [stage, enter],
  );

  const handle = useMemo((): CardsHandle => {
    const comeBack = () => {
      waitingToOpen.current = null;
      setStage((now) =>
        now.at === "leaving" || now.at === "shown" ? { at: "pulled", from: now.from } : now,
      );
      drag.moveTo(0);
    };
    return {
      show: () => {
        const { stage, inFront } = latest.current;
        if (stage.at !== "view") return;
        others.setValue(1);
        setStage({ at: "leaving", from: inFront });
        drag.moveTo(1, travelPace("in", reducingMotion()));
      },
      hold: (finger, time) => {
        const { stage, inFront, pull } = latest.current;
        if (stage.at === "shown") return;
        gripped.current = null;
        waitingToOpen.current = null;
        landing.current = false;
        setFollowed(true);
        others.stopAnimation();
        others.setValue(1);
        const from =
          stage.at === "view" ? inFront : stage.at === "entering" ? stage.to : stage.from;
        setStage({ at: "pulled", from });
        drag.hold(pull.distance, finger.dy, time, finger.since);
      },
      pull: (finger, time) => {
        const grip = gripped.current;
        if (grip) {
          const above = finger.dy < grip.line;
          if (above !== grip.above) {
            grip.above = above;
            feel("cross");
            if (above) heldRow.row?.back();
            else heldRow.row?.grip(finger, time);
          }
          if (!above) heldRow.row?.slide(finger, time);
          return;
        }
        drag.follow(finger.dy, time);
        const { pull } = latest.current;
        const at = drag.heldAt;
        if (at === null || at < pull.letGoAt.goesOnAt) return;
        gripped.current = {
          above: false,
          line: finger.dy - (at - pull.letGoAt.goesOnAt) * pull.distance,
        };
        setStage((now) => (now.at === "pulled" ? { ...now, at: "leaving" } : now));
        drag.moveTo(1, paces.touch);
        heldRow.row?.grip(finger, time);
      },
      letGo: (time) => {
        const grip = gripped.current;
        gripped.current = null;
        if (grip?.above) {
          heldRow.row?.back();
          comeBack();
        } else if (grip) {
          landing.current = heldRow.row?.letGo(time) ?? false;
        } else if (drag.held && drag.letGo(time) === 1) {
          setStage((now) => (now.at === "pulled" ? { ...now, at: "leaving" } : now));
        }
      },
      jumpTo: (place) => {
        const { stage, inFront } = latest.current;
        if (stage.at === "shown") {
          open(place, null);
          return;
        }
        if (stage.at !== "view" || samePlace(place, inFront)) return;
        others.setValue(1);
        drag.restAt(1);
        enter(inFront, place, null);
      },
    };
  }, [drag, others, heldRow, open, enter]);

  const catcher = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drag.moving,
        onPanResponderGrant: (event) => handle.hold(fingerOf(event), event.nativeEvent.timestamp),
        onPanResponderMove: (event) => handle.pull(fingerOf(event), event.nativeEvent.timestamp),
        onPanResponderRelease: ({ nativeEvent }) => handle.letGo(nativeEvent.timestamp),
        onPanResponderTerminate: ({ nativeEvent }) => handle.letGo(nativeEvent.timestamp),
        onPanResponderTerminationRequest: () => false,
      }),
    [drag, handle],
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
    (): CardHome => (wide ? likelyOpenHome(size) : likelyPileHome(size, insets)),
    [wide, size, insets],
  );
  const flyingHome = home ?? (stage.at === "entering" ? fallback : null);
  const flying: FlyingCard | null =
    !dissolves && flyingPlace && flyingHome && size.width > 0
      ? { place: flyingPlace, way: cardWay(flyingHome, inRow, cards.tallness) }
      : null;

  const away = flying !== null;
  const homes = useMemo((): CardHomes => ({ say, away }), [say, away]);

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
    heldRow,
    catcher: dissolves ? null : catcher.panHandlers,
    looks,
    progress,
    flying,
    hidden: flying?.place ?? null,
    settled: stage.at === "shown",
    homes,
    paper,
    size,
    setSize,
    setFromCard,
    open,
    openArchived,
    close,
  };
}

function dragOptions(
  letGoAt: LetGoPoint,
  onRest?: (rest: number) => void,
  pointsPerUnit?: number,
): PaperDragOptions {
  return { rests: () => [0, 1], letGoAt, felt: true, onRest, pointsPerUnit };
}

function likelyPileHome(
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

function likelyOpenHome(size: { width: number; height: number }): CardHome {
  return { frame: { x: 0, y: 0, width: size.width, height: size.height }, lies: "open", turn: 0 };
}
