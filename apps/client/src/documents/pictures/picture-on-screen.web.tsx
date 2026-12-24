import type { CSSProperties } from "react";

/** A picture's file, from an address the household or this device gives, over the whole view around
 *  it. With `ahead`, it loads before it's on the screen. */
export function PictureOnScreen({
  address,
  ahead,
  dimmed,
  onFailed,
}: {
  address: string;
  ahead: boolean;
  /** Whether it's a little darker, as in the dark. */
  dimmed: boolean;
  onFailed: () => void;
}) {
  return (
    <img
      src={address}
      alt=""
      draggable={false}
      decoding="async"
      loading={ahead ? "eager" : "lazy"}
      onError={onFailed}
      style={dimmed ? { ...fills, ...darker } : fills}
    />
  );
}

const fills: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  objectFit: "cover",
};

const darker: CSSProperties = { filter: "brightness(.9)" };
