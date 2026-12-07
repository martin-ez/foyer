import { createContext, use, useLayoutEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CaptureButton } from "../design/buttons";
import { useLayout } from "../design/styles";
import { useInFront } from "./in-front";

/** The capture, which the frame opens and closes, and where its button is: in the frame's corner,
 *  unless the view in front puts it at the foot of its list. */
export type CapturePlace = {
  shown: boolean;
  toggle: () => void;
  /** Takes the button out of the corner while a view holds it at its list's foot, until the
   *  returned function lets it go. */
  holdAtFoot: () => () => void;
};

export const CapturePlaceContext = createContext<CapturePlace | null>(null);

/** The frame's capture, opened with `shown`, and how many views in front hold its button at the
 *  foot of their list. */
export function useCapturePlace(): CapturePlace & { atFoot: boolean } {
  const [shown, setShown] = useState(false);
  const [holders, setHolders] = useState(0);
  const [holdAtFoot] = useState(() => () => {
    setHolders((count) => count + 1);
    return () => setHolders((count) => count - 1);
  });
  return { shown, toggle: () => setShown((was) => !was), holdAtFoot, atFoot: holders > 0 };
}

/** The capture button, in the corner of the frame. */
export function CaptureInCorner({ capture }: { capture: CapturePlace }) {
  return <CaptureButton label="Capture a task" expanded={capture.shown} onPress={capture.toggle} />;
}

/** The capture button at the foot of a view's list, on a wide screen, `inset` points in from the
 *  list's right edge and its foot, in place of the frame's corner while the view is in front. On a
 *  phone, it stays in the corner. */
export function CaptureAtFoot({ inset }: { inset: number }) {
  const capture = use(CapturePlaceContext);
  const inFront = useInFront();
  const { wide } = useLayout();
  const holding = capture !== null && inFront && wide;
  const hold = capture?.holdAtFoot;
  useLayoutEffect(() => (holding && hold ? hold() : undefined), [holding, hold]);
  if (!holding) return null;
  return (
    <View style={[styles.foot, { right: inset, bottom: inset }]}>
      <CaptureButton label="Capture a task" expanded={capture.shown} onPress={capture.toggle} />
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { position: "absolute" },
});
