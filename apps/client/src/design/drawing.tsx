import { type ReactNode, useId } from "react";
import Svg, {
  ClipPath,
  Circle as SvgCircle,
  G as SvgGroup,
  Path as SvgPath,
  Rect as SvgRect,
  Text as SvgText,
} from "react-native-svg";

/** The shapes a drawing is made of: an outline, a circle, a rectangle and letters, and some of them
 *  together. */
export const Path = SvgPath;
export const Circle = SvgCircle;
export const Rect = SvgRect;
export const Letters = SvgText;
export const Group = SvgGroup;

/** Shapes of which only what's inside the outline `to` shows. */
export function Clipped({ to, children }: { to: string; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <ClipPath id={id}>
        <SvgPath d={to} />
      </ClipPath>
      <SvgGroup clipPath={`url(#${id})`}>{children}</SvgGroup>
    </>
  );
}

/** A drawing made of outlines, `width` by `height`, that shows the part `box` of what's in it, as
 *  `[width, height]` from its top-left corner. It says nothing to screen readers, so what it marks
 *  says it in words. */
export function Drawing({
  width,
  height,
  box,
  stretched = false,
  children,
}: {
  width: number | string;
  height: number;
  box: readonly [width: number, height: number];
  stretched?: boolean;
  children: ReactNode;
}) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${box[0]} ${box[1]}`}
      preserveAspectRatio={stretched ? "none" : "xMidYMid"}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      style={{ flexShrink: 0, overflow: "visible", pointerEvents: "none" }}
    >
      {children}
    </Svg>
  );
}
