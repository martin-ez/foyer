import { memo, useEffect, useLayoutEffect, useRef } from "react";
import type { HostInstance } from "react-native";
import { drawnNumber, NumberDisc, NumberLeft } from "../../design/cloth";
import type { Drawn } from "../../design/drawn-square";
import { Motion, moveOnce } from "../../design/motion";
import { type MovedLook, track } from "../../design/moved-look";
import { elementOf } from "../../design/moved-view";
import { type Pace, paces } from "../../design/tokens";
import type { Box } from "./board-layout";
import { DrawnPart, MovedPart } from "./drawn-part";

/** The number in the middle of a square that starts at `x` and `y`: how many cloths it still waits
 *  for, with a ring while a held cloth is above it. Once it `turned` to another one it counts down, or
 *  shrinks away at none left, `after` some milliseconds. */
export const NumberOnSquare = memo(function NumberOnSquare({
  x,
  y,
  scale,
  left,
  isUnderHeld,
  turned,
  was,
  after,
}: {
  x: number;
  y: number;
  scale: number;
  left: number;
  isUnderHeld: boolean;
  /** Which change made it another number, or 0 for none. */
  turned: number;
  was: number;
  after: number;
}) {
  const at = placeOf({ x, y });
  const digits = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (turned > 0 && digits.current) {
      moveOnce(elementOf(digits.current), paces.counts, {
        translateY: track(-14 * scale, 0),
        opacity: track(0, 1),
      });
    }
  }, [turned, scale]);
  const ring = !isUnderHeld ? null : left < 0 ? "tooMany" : "ink";
  const above = isUnderHeld ? overHeld : undefined;
  return (
    <>
      {turned > 0 && left <= 0 && was > 0 ? (
        <Goes key={turned} at={at} scale={scale} after={after} pace={paces.shrinks} look={shrinks}>
          <NumberDisc ring={null} />
          <NumberLeft left={was} />
        </Goes>
      ) : null}
      {left === 0 ? null : (
        <>
          <DrawnPart at={at} scale={scale} style={above}>
            <NumberDisc ring={ring} />
          </DrawnPart>
          <DrawnPart ref={digits} at={at} scale={scale} style={above}>
            <NumberLeft left={left} />
          </DrawnPart>
        </>
      )}
    </>
  );
});

const shrinks: MovedLook = { scale: track(1, 0.2), opacity: track(1, 0) };

/** A square that couldn't be covered shaking its head, once. */
export const Refuses = memo(function Refuses({ x, y, scale }: Drawn & { scale: number }) {
  const look: MovedLook = {
    translateX: { at: [0, 0.25, 0.6, 0.9], is: [0, -7 * scale, 6 * scale, 0] },
    opacity: { at: [0.9, 1], is: [1, 0] },
  };
  return (
    <Goes at={placeOf({ x, y })} scale={scale} after={0} pace={paces.shakes} look={look} isAbove>
      <NumberDisc ring="tooMany" />
      <NumberLeft left={-1} />
    </Goes>
  );
});

function Goes({
  at,
  scale,
  after,
  pace,
  look,
  isAbove = false,
  children,
}: {
  at: Box;
  scale: number;
  after: number;
  pace: Pace;
  look: MovedLook;
  isAbove?: boolean;
  children: React.ReactNode;
}) {
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(0);
  const motion = kept.current;
  useEffect(() => {
    const timer = setTimeout(() => motion.to(1, pace), after);
    return () => clearTimeout(timer);
  }, [motion, pace, after]);
  return (
    <MovedPart
      at={at}
      scale={scale}
      motion={motion}
      look={look}
      style={isAbove ? overHeld : undefined}
    >
      {children}
    </MovedPart>
  );
}

const overHeld = { zIndex: 2 } as const;

function placeOf({ x, y }: Drawn): Box {
  const { width, height } = drawnNumber;
  return { x: x + 50 - width / 2, y: y + 50 - height / 2, width, height };
}
