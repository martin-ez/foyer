import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  type HostInstance,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button } from "../design/buttons";
import { moveAt, useReduceMotion } from "../design/motion";
import { text, textState, useLayout } from "../design/styles";
import { boxShadow, colours, depth, paces, radii, sizes, spacing } from "../design/tokens";
import type { Size } from "../page/sheet-camera";
import { useKeyboardHeight } from "./keyboard-height";
import { usePaletteHeight } from "./palette-height";
import { useHeldList } from "./sheets";
import { setTestHooks } from "./test-hooks";
import { undoPlace } from "./undo-place";

/** A change that can be put back: what it did, said as a sentence such as "Light bulbs is in
 *  Home", and how to put it back. Without `undo`, the message only says what happened, such as
 *  why something couldn't be done. */
export type UndoOffer = { message: string; undo?: () => void };

type Offered = { offer: UndoOffer; id: number; shown: boolean };

const shownMilliseconds = 6_000;
const withScreenReaderMilliseconds = 15_000;
const useNativeDriver = Platform.OS !== "web";

const OfferUndoContext = createContext<((offer: UndoOffer) => void) | null>(null);

/** Offers to put back a change just made: shows the offer's message with Undo at the foot of the
 *  view for a moment, in place of any offered before, or the message alone when there's nothing
 *  to put back. */
export function useOfferUndo(): (offer: UndoOffer) => void {
  const offer = use(OfferUndoContext);
  if (!offer) throw new Error("Offering Undo needs OffersUndo around it.");
  return offer;
}

/** Lets the views in `children` offer Undo with `useOfferUndo`, and draws the message that offers
 *  it over them, rising at their foot and going back down after a moment, or once Undo is pressed.
 *  It stays while a pointer is over Undo or Undo has the focus, and longer for a screen reader. */
export function OffersUndo({ children }: { children: ReactNode }) {
  const [offered, setOffered] = useState<Offered | null>(null);
  const [held, setHeld] = useState(false);
  const lastId = useRef(0);
  const screenReader = useVoiceOver();

  const offer = useCallback((made: UndoOffer) => {
    lastId.current += 1;
    setOffered({ offer: made, id: lastId.current, shown: true });
    setHeld(false);
    if (Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(made.message);
  }, []);
  const dismiss = useCallback(
    (id: number) => setOffered((was) => (was?.id === id ? { ...was, shown: false } : was)),
    [],
  );
  const gone = useCallback(() => {
    setOffered((was) => (was?.shown === false ? null : was));
    setHeld(false);
  }, []);

  const showing = offered?.shown ? offered.id : null;
  useEffect(() => {
    if (showing === null || held) return;
    const timer = setTimeout(
      () => dismiss(showing),
      screenReader ? withScreenReaderMilliseconds : shownMilliseconds,
    );
    return () => clearTimeout(timer);
  }, [showing, held, screenReader, dismiss]);

  return (
    <OfferUndoContext value={offer}>
      {children}
      <UndoMessage
        offered={offered}
        onUndo={(was) => {
          if (!was.shown) return;
          was.offer.undo?.();
          dismiss(was.id);
        }}
        onHeld={setHeld}
        onGone={gone}
      />
    </OfferUndoContext>
  );
}

function UndoMessage({
  offered,
  onUndo,
  onHeld,
  onGone,
}: {
  offered: Offered | null;
  onUndo: (offered: Offered) => void;
  onHeld: (held: boolean) => void;
  onGone: () => void;
}) {
  const layout = useLayout();
  const keyboard = Math.max(useKeyboardHeight(), usePaletteHeight());
  const layerRef = useRef<HostInstance>(null);
  const [frame, setFrame] = useState<Size>({ width: 0, height: 0 });
  const [height, setHeight] = useState<number>(sizes.message.height);
  const [motion] = useState(() => new Animated.Value(0));
  const reduce = useReduceMotion();
  const present = offered !== null;
  const shown = offered?.shown ?? false;
  const list = useHeldList(layerRef, true);
  const place = undoPlace({ frame, layout, keyboard, list: list.box });

  const offeredId = offered?.id;
  const measureList = list.measure;
  useEffect(() => {
    if (offeredId !== undefined) measureList();
  }, [offeredId, measureList]);

  const latestGone = useRef(onGone);
  latestGone.current = onGone;
  useEffect(() => {
    if (!present) return;
    const pace = reduce ? paces.dissolve : shown ? paces.settle : paces.travelOut;
    const moving = moveAt(motion, shown ? 1 : 0, pace, useNativeDriver);
    moving.start(({ finished }) => {
      if (finished && !shown) latestGone.current();
    });
    return () => moving.stop();
  }, [motion, present, shown, reduce]);

  return (
    <View
      ref={layerRef}
      style={styles.layer}
      onLayout={({ nativeEvent }) => {
        setFrame({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
        measureList();
      }}
    >
      <Animated.View
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
        style={[
          styles.message,
          offered?.offer.undo ? null : styles.alone,
          shown ? null : styles.inert,
          {
            left: place.left,
            width: place.width,
            bottom: place.bottom,
            opacity: motion,
            transform: [
              {
                translateY: reduce
                  ? 0
                  : motion.interpolate({
                      inputRange: [0, 1],
                      outputRange: [place.bottom + height, 0],
                    }),
              },
            ],
          },
        ]}
      >
        <Text
          style={[text.message, textState.reversed, styles.words]}
          role="status"
          accessibilityLiveRegion="polite"
        >
          {offered?.offer.message ?? ""}
        </Text>
        {offered?.offer.undo ? (
          <Button title="Undo" look="reversed" onPress={() => onUndo(offered)} onHeld={onHeld} />
        ) : null}
      </Animated.View>
    </View>
  );
}

function useVoiceOver(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    let listening = true;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (listening) setOn(enabled);
    });
    const changing = AccessibilityInfo.addEventListener("screenReaderChanged", setOn);
    return () => {
      listening = false;
      changing.remove();
    };
  }, []);
  return on;
}

/** Draws nothing, and lets checks offer Undo with `foyerTest.offerUndo(message)` and read which
 *  offers were undone with `foyerTest.undone()`. Put it inside `OffersUndo`. Null in production
 *  builds, which leave it out. */
export const UndoForChecks = __DEV__ ? OfferForChecks : null;

function OfferForChecks() {
  const offer = useOfferUndo();
  useEffect(() => {
    const undone: string[] = [];
    return setTestHooks({
      offerUndo: (message) => offer({ message, undo: () => undone.push(message) }),
      undone: () => [...undone],
    });
  }, [offer]);
  return null;
}

const styles = StyleSheet.create({
  layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "box-none" },
  inert: { pointerEvents: "none" },
  message: {
    position: "absolute",
    minHeight: sizes.message.height,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    paddingLeft: spacing.large,
    paddingRight: spacing.extraSmall,
    paddingVertical: spacing.extraSmall,
    borderRadius: radii.message,
    backgroundColor: colours.black,
    boxShadow: boxShadow(depth.lifted),
  },
  alone: { paddingRight: spacing.large, paddingVertical: spacing.medium },
  words: { flex: 1 },
});
