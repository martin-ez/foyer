import { router } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { type Animated, PanResponder, type ViewStyle } from "react-native";
import type { Place } from "../cards/card-contents";
import { samePlace } from "../cards/card-order";
import { reducingMotion, useReduceMotion } from "../design/motion";
import { PaperDrag } from "../design/paper-drag";
import { cards, letGoPoints, travelPace } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { type Frame, middleFrame, pullIntoTheCard, shrunkInto } from "./card-frames";
import type { CardsHandle } from "./cards-handle";
import { placeHref } from "./places";

/** Where the views stand with all the cards: the view in front alone; `pulled` toward its card by a
 *  finger, or going back from there; `leaving` into its card, or `entering` out of a card into its
 *  view, on their own; or shrunk into its card, with all the cards `shown` around it. */
export type CardsStage =
  | { at: "view" }
  | { at: "pulled" | "leaving" | "shown"; from: Place }
  | { at: "entering"; from: Place };

/** Moves between the view in front, at `inFront`, and all the cards: out, as the view shrinks into
 *  its card while the others come in around it, and in, as a card grows into its view. A pull
 *  follows the finger, goes on at its speed once let go, and a touch while the view moves stops it
 *  under the finger to pull again. Gives the view's handle, how the view and the cards look at each
 *  moment, what catches a touch while they move, or null while they dissolve with Reduce Motion
 *  on, and what the cards ask for. */
export function useCardsMove(inFront: Place) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [stage, setStage] = useState<CardsStage>({ at: "view" });
  const [card, setCard] = useState<Frame | null>(null);
  const [followed, setFollowed] = useState(false);
  const [drag] = useState(
    () =>
      new PaperDrag(0, {
        rests: () => [0, 1],
        letGoAt: letGoPoints.pull,
        felt: true,
        onRest: (rest) => {
          setFollowed(false);
          if (rest === 1) {
            setStage((now) =>
              now.at === "leaving" || now.at === "pulled" ? { ...now, at: "shown" } : now,
            );
          } else {
            setStage({ at: "view" });
            setCard(null);
          }
        },
      }),
  );
  const progress = drag.value;
  const dissolves = useReduceMotion() && !followed;
  const latest = useRef({ inFront, stage, size, card });
  latest.current = { inFront, stage, size, card };
  const touchedAt = useRef(0);
  const intoTheCard = useCallback((card: Frame | null) => {
    const { size } = latest.current;
    return shrunkInto(size, card ?? middleFrame(size, cards.front.phone, cards.tallness));
  }, []);
  const setFromCard = useCallback(
    (card: Frame | null) => {
      setCard(card);
      const shrunk = intoTheCard(card);
      drag.regrip((share) => pullIntoTheCard(shrunk, touchedAt.current, share));
    },
    [drag, intoTheCard],
  );

  const handle = useMemo((): CardsHandle => {
    return {
      show: () => {
        const { stage, inFront } = latest.current;
        if (stage.at !== "view") return;
        setStage({ at: "leaving", from: inFront });
        drag.moveTo(1, travelPace("out", reducingMotion()));
      },
      hold: (y, dy, time, since) => {
        const { stage, inFront } = latest.current;
        if (stage.at === "shown") return;
        setFollowed(true);
        const from = stage.at === "view" || stage.at === "entering" ? inFront : stage.from;
        setStage({ at: "pulled", from });
        touchedAt.current = y;
        const shrunk = intoTheCard(latest.current.card);
        drag.hold((share) => pullIntoTheCard(shrunk, y, share), dy, time, since);
      },
      pull: (dy, time) => drag.follow(dy, time),
      letGo: (time) => {
        if (!drag.held) return;
        if (drag.letGo(time) === 1) {
          setStage((now) => (now.at === "pulled" ? { ...now, at: "leaving" } : now));
        }
      },
    };
  }, [drag, intoTheCard]);

  const catcher = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => drag.moving,
        onPanResponderGrant: (event) => {
          const { y, dy, since } = fingerOf(event);
          handle.hold(y, dy, event.nativeEvent.timestamp, since);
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
      setCard(from);
      setStage({ at: "entering", from: stage.from });
      if (!samePlace(place, inFront)) router.navigate(placeHref(place));
      drag.moveTo(0, travelPace("in", reducingMotion()));
    },
    [drag],
  );
  const openArchived = useCallback(
    (spaceId: string) => open({ kind: "space", spaceId }, null),
    [open],
  );
  const close = useCallback(() => {
    const { stage } = latest.current;
    if (stage.at === "shown") open(stage.from, card);
  }, [card, open]);

  const looks = useMemo(() => {
    const inside = { width: size.width, height: size.height };
    if (dissolves) {
      const view: Animated.WithAnimatedValue<ViewStyle> = {
        position: "absolute",
        top: 0,
        left: 0,
        width: size.width,
        height: size.height,
        overflow: "hidden",
        opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
      };
      return { view, inside, allCards: { opacity: progress } };
    }
    const into = card ?? middleFrame(size, cards.front.phone, cards.tallness);
    const shrunk = shrunkInto(size, into);
    const along = (end: number, start = 0) =>
      progress.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
    const view: Animated.WithAnimatedValue<ViewStyle> = {
      position: "absolute",
      top: 0,
      left: 0,
      width: size.width,
      height: along(shrunk.height, size.height),
      overflow: "hidden",
      transformOrigin: "top left",
      transform: [
        { translateX: along(shrunk.x) },
        { translateY: along(shrunk.y) },
        { scale: along(shrunk.scale, 1) },
      ],
      borderRadius: along(cards.corners.paper / shrunk.scale),
      opacity: progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
    };
    const allCards: Animated.WithAnimatedValue<ViewStyle> = {
      opacity: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, 1, 1] }),
    };
    return { view, inside, allCards };
  }, [card, progress, size, dissolves]);

  return {
    stage,
    handle,
    catcher: dissolves ? null : catcher.panHandlers,
    looks,
    setSize,
    setFromCard,
    open,
    openArchived,
    close,
  };
}
