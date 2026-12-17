import { useEffect, useMemo, useRef, useState } from "react";
import { Animated } from "react-native";
import { FingerSpeed } from "../design/letting-go";
import { letGo, moveAt, reducingMotion } from "../design/motion";
import { paces, pageZoom } from "../design/tokens";
import { keepZoom, readKeptZoom } from "./kept-zoom";
import type { Writing } from "./writing";
import {
  closestWidth,
  doubleTapped,
  keptStep,
  restAfterZoom,
  type StepWidths,
  stepBackFrom,
  stepOnFrom,
  stepSlop,
  widthAt,
  type ZoomedPaper,
  type ZoomStep,
} from "./zoom-steps";

type Zoom = { step: ZoomStep; width: number | null; byLayout: boolean };

/** A page zoomed in steps, as `useZoomSteps` holds it. */
export type ZoomSteps = {
  /** How wide the page is on the screen now, once its steps are known. */
  width: number | null;
  /** The step it lies at, or heads to, or that the fingers took it from. */
  step: ZoomStep;
  /** Whether its layout moved it where it is, rather than the fingers. */
  byLayout: boolean;
  /** The widest the fingers zoom it to, once its steps are known. */
  largest: number | null;
  /** The step `stepBack` settles the page at. */
  back: ZoomStep;
  /** Settles the page at `step`. */
  moveTo: (step: ZoomStep) => void;
  /** Settles the page one step back from where it is. */
  stepBack: () => void;
  /** Settles the page one step closer than it is, up to edge to edge. */
  stepOn: () => void;
  onWidth: (width: number, time: number) => void;
  onLetGo: (time: number) => void;
  onCatch: () => void;
  onDoubleTap: () => void;
  /** Whether the Pencil is writing on the page now. */
  writing: boolean;
  /** Hears the Pencil write on the page. */
  pencil: Writing;
};

/** Holds a `kind` of page that zooms in steps `widths` wide, from the step the device kept for it:
 *  following the fingers, settling at a step once they let go, going on at their speed, or staying
 *  where they leave it beyond edge to edge, and keeping the step it rests at for next time. */
export function useZoomSteps(kind: ZoomedPaper, widths: StepWidths | null): ZoomSteps {
  const [zoom, setZoomNow] = useState<Zoom>(() => ({
    step: keptStep(readKeptZoom(kind)),
    width: null,
    byLayout: true,
  }));
  const latest = useRef({ zoom, widths, kind });
  latest.current.widths = widths;
  latest.current.kind = kind;
  const motion = useRef<Animated.CompositeAnimation | null>(null);
  const heading = useRef<ZoomStep>(zoom.step);
  const speed = useRef(new FingerSpeed());
  const before = useRef<ZoomStep>(zoom.step === "edge" ? "across" : zoom.step);
  const [writing, setWriting] = useState(false);
  const writingUntil = useRef(0);
  const stopWriting = useRef<ReturnType<typeof setTimeout> | null>(null);

  const moves = useMemo(() => {
    const setZoom = (next: Zoom) => {
      latest.current.zoom = next;
      setZoomNow(next);
    };
    const widthNow = () => {
      const { widths, zoom } = latest.current;
      return widths ? (zoom.width ?? widthAt(widths, zoom.step)) : null;
    };
    const widthHeadedFor = () => {
      const { widths } = latest.current;
      return motion.current && widths ? widthAt(widths, heading.current) : widthNow();
    };
    const stop = () => {
      motion.current?.stop();
      motion.current = null;
    };
    const rest = (step: ZoomStep) => {
      setZoom({ step, width: null, byLayout: true });
      if (step !== "edge") before.current = step;
      void keepZoom(latest.current.kind, step);
    };
    const moveTo = (step: ZoomStep, lettingGo: { speed: number } | null = null) => {
      stop();
      const { widths } = latest.current;
      const from = widthNow();
      if (!widths || from === null) {
        rest(step);
        return;
      }
      const to = widthAt(widths, step);
      if (reducingMotion() || Math.abs(to - from) < stepSlop) {
        rest(step);
        return;
      }
      const moving = new Animated.Value(from);
      moving.addListener(({ value }) => setZoom({ step, width: value, byLayout: true }));
      const towards = lettingGo && (to - from) * lettingGo.speed > 0 ? lettingGo.speed : 0;
      const animation = lettingGo
        ? letGo(moving, to, towards * 1000, false)
        : moveAt(moving, to, paces.settle, false);
      motion.current = animation;
      heading.current = step;
      animation.start(({ finished }) => {
        moving.removeAllListeners();
        if (!finished) return;
        motion.current = null;
        rest(step);
      });
    };
    return {
      moveTo: (step: ZoomStep) => moveTo(step),
      stepBack: () => {
        const { widths } = latest.current;
        const width = widthHeadedFor();
        if (!widths || width === null) return;
        moveTo(stepBackFrom(widths, width));
      },
      stepOn: () => {
        const { widths } = latest.current;
        const width = widthHeadedFor();
        if (!widths || width === null) return;
        moveTo(stepOnFrom(widths, width));
      },
      onWidth: (width: number, time: number) => {
        stop();
        if (latest.current.zoom.byLayout) speed.current.start(width, time);
        else speed.current.move(width, time);
        setZoom({ step: latest.current.zoom.step, width, byLayout: false });
      },
      onLetGo: (time: number) => {
        const { widths, zoom } = latest.current;
        if (!widths || zoom.byLayout || zoom.width === null) return;
        const lettingGo = { speed: speed.current.at(time) };
        const after = restAfterZoom(widths, zoom.step, zoom.width, lettingGo.speed);
        if (after.width !== null) {
          setZoom({
            step: "edge",
            width: Math.min(after.width, closestWidth(widths)),
            byLayout: false,
          });
          void keepZoom(latest.current.kind, "edge");
          return;
        }
        moveTo(after.step, lettingGo);
      },
      onCatch: () => {
        if (!motion.current) return;
        stop();
        setZoom({ ...latest.current.zoom, byLayout: false });
      },
      onDoubleTap: () => {
        const { widths } = latest.current;
        const width = widthNow();
        if (!widths || width === null) return;
        moveTo(doubleTapped(widths, width, before.current));
      },
    };
  }, []);

  const pencil = useMemo<Writing>(
    () => ({
      wrote: () => {
        writingUntil.current = Date.now() + pageZoom.writing;
        setWriting(true);
        if (stopWriting.current) clearTimeout(stopWriting.current);
        stopWriting.current = setTimeout(() => setWriting(false), pageZoom.writing);
      },
      writing: () => Date.now() < writingUntil.current,
    }),
    [],
  );

  useEffect(
    () => () => {
      motion.current?.stop();
      if (stopWriting.current) clearTimeout(stopWriting.current);
    },
    [],
  );

  const width = widths ? (zoom.width ?? widthAt(widths, zoom.step)) : null;
  return {
    width,
    step: zoom.step,
    back: widths && width !== null ? stepBackFrom(widths, width) : "fitted",
    byLayout: zoom.byLayout,
    largest: widths ? closestWidth(widths) : null,
    ...moves,
    writing,
    pencil,
  };
}
