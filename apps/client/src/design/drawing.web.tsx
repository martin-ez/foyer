import { type ReactNode, useId } from "react";

/** The shapes a drawing is made of: an outline, a circle, a rectangle and letters, and some of them
 *  together. */
export const Path = "path";
export const Circle = "circle";
export const Rect = "rect";
export const Letters = "text";
export const Group = "g";

/** Shapes of which only what's inside the outline `to` shows. */
export function Clipped({ to, children }: { to: string; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <clipPath id={id}>
        <path d={to} />
      </clipPath>
      <g clipPath={`url(#${id})`}>{children}</g>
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
    <svg
      aria-hidden="true"
      width={width}
      height={height}
      viewBox={`0 0 ${box[0]} ${box[1]}`}
      preserveAspectRatio={stretched ? "none" : undefined}
      style={{ display: "block", flexShrink: 0, overflow: "visible" }}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}
