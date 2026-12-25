import { type CSSProperties, useEffect, useRef } from "react";
import { useDesign } from "./design";
import { useFingerOn } from "./finger-on";
import type { Sliding } from "./sliding";

/** A knob in the groove it slides along. A browser's slider says nothing when it's let go where it
 *  started, so `onSet` is also told once the finger or the mouse is lifted. */
export function Knob({ name, says, value, least, most, step, onSlide, onSet }: Sliding) {
  const { colours, sizes } = useDesign();
  const input = useRef<HTMLInputElement>(null);
  const told = useRef(onSet);
  told.current = onSet;
  const finger = useFingerOn();
  const pointer = useRef<number>(null);
  const hasSlid = useRef(false);
  useEffect(() => {
    const slider = input.current;
    const set = () => {
      if (!slider || !hasSlid.current) return;
      hasSlid.current = false;
      told.current(Number(slider.value));
    };
    const ended = ({ pointerId }: PointerEvent) => {
      if (pointerId !== pointer.current) return;
      finger.lifted();
      set();
    };
    slider?.addEventListener("change", set);
    window.addEventListener("pointerup", ended);
    window.addEventListener("pointercancel", ended);
    return () => {
      slider?.removeEventListener("change", set);
      window.removeEventListener("pointerup", ended);
      window.removeEventListener("pointercancel", ended);
    };
  }, [finger]);
  const look = {
    "--knob": `${sizes.knob}px`,
    "--groove": `${sizes.groove}px`,
    "--filled": (value - least) / (most - least),
    "--fill": colours.ink,
    "--empty": colours.groove,
  } as CSSProperties;
  return (
    <input
      ref={input}
      type="range"
      aria-label={name}
      aria-valuetext={says}
      min={least}
      max={most}
      step={step}
      value={value}
      onChange={(event) => {
        hasSlid.current = true;
        onSlide(Number(event.target.value));
      }}
      onPointerDown={({ button, pointerId }) => {
        if (button !== 0) return;
        pointer.current = pointerId;
        finger.landed();
      }}
      style={look}
    />
  );
}
