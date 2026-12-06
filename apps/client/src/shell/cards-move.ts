import { router } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Animated, Easing, type ViewStyle } from "react-native";
import type { Place } from "../cards/card-contents";
import { samePlace } from "../cards/card-order";
import { cards } from "../design/tokens";
import { type Frame, goesOnIntoTheCard, middleFrame, pulledShare, shrunkInto } from "./card-frames";
import type { CardsHandle } from "./cards-handle";
import { placeHref } from "./places";

const moveMilliseconds = 320;
const easing = Easing.out(Easing.cubic);

/** Where the views stand with all the cards: the view in front alone; `pulled` toward its card by a
 *  finger; `leaving` into its card, or `entering` out of a card into its view, on their own; or
 *  shrunk into its card, with all the cards `shown` around it. */
export type CardsStage =
  | { at: "view" }
  | { at: "pulled" | "leaving" | "shown"; from: Place }
  | { at: "entering"; from: Place };

/** Moves between the view in front, at `inFront`, and all the cards: out, as the view shrinks into
 *  its card while the other cards come in around it, and in, as a card grows into its view while
 *  the others fade away. Gives the view's handle, how the view and the cards look at each moment,
 *  and what all the cards report and ask for. */
export function useCardsMove(inFront: Place) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [stage, setStage] = useState<CardsStage>({ at: "view" });
  const [card, setCard] = useState<Frame | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const latest = useRef({ inFront, stage, size });
  latest.current = { inFront, stage, size };

  const move = useCallback(
    (to: 0 | 1, then: () => void) => {
      progress.stopAnimation();
      Animated.timing(progress, {
        toValue: to,
        duration: moveMilliseconds,
        easing,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) then();
      });
    },
    [progress],
  );
  const arrive = useCallback(() => {
    setStage((now) =>
      now.at === "leaving" || now.at === "pulled" ? { ...now, at: "shown" } : now,
    );
  }, []);
  const backInTheView = useCallback(() => {
    setStage({ at: "view" });
    setCard(null);
  }, []);

  const handle = useMemo((): CardsHandle => {
    const leave = (at: "pulled" | "leaving") => {
      const { stage, inFront } = latest.current;
      if (stage.at === "view") setStage({ at, from: inFront });
      else if (stage.at === "pulled" || stage.at === "leaving") setStage({ ...stage, at });
    };
    return {
      show: () => {
        if (latest.current.stage.at !== "view") return;
        leave("leaving");
        move(1, arrive);
      },
      pull: (dy) => {
        const { stage, size } = latest.current;
        if (stage.at !== "view" && stage.at !== "pulled") return;
        leave("pulled");
        progress.setValue(pulledShare(dy, size.height));
      },
      letGo: (dy, speed) => {
        const { stage, size } = latest.current;
        if (stage.at !== "pulled") return;
        if (goesOnIntoTheCard(pulledShare(dy, size.height), speed)) {
          leave("leaving");
          move(1, arrive);
        } else {
          move(0, backInTheView);
        }
      },
    };
  }, [arrive, backInTheView, move, progress]);

  /** Grows `place`'s card, lying at `from`, into its view, opening it. */
  const open = useCallback(
    (place: Place, from: Frame | null) => {
      const { stage, inFront } = latest.current;
      if (stage.at !== "shown") return;
      setCard(from);
      setStage({ at: "entering", from: stage.from });
      if (!samePlace(place, inFront)) router.navigate(placeHref(place));
      move(0, backInTheView);
    },
    [backInTheView, move],
  );
  /** Opens the archived space `spaceId`, which has no card, from the middle of the screen. */
  const openArchived = useCallback(
    (spaceId: string) => open({ kind: "space", spaceId }, null),
    [open],
  );
  /** Goes back into the view the cards were opened from. */
  const close = useCallback(() => {
    const { stage } = latest.current;
    if (stage.at === "shown") open(stage.from, card);
  }, [card, open]);

  const looks = useMemo(() => {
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
    return { view, inside: { width: size.width, height: size.height }, allCards };
  }, [card, progress, size]);

  return {
    stage,
    handle,
    looks,
    setSize,
    /** Where the card the cards were opened from lies, as all the cards report it. */
    setFromCard: setCard,
    open,
    openArchived,
    close,
  };
}
