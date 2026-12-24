import { type CSSProperties, useEffect, useRef } from "react";
import { useDesign } from "./design";
import { useFingerOn } from "./finger-on";
import type { Sliding } from "./sliding";

/** A knob in the groove it slides along. */
export function Knob({ name, says, value, least, most, step, onSlide, onSet }: Sliding) {
  const { colours, sizes } = useDesign();
  const input = useRef<HTMLInputElement>(null);
  const told = useRef(onSet);
  told.current = onSet;
  useEffect(() => {
    const slider = input.current;
    const set = () => slider && told.current(Number(slider.value));
    slider?.addEventListener("change", set);
    return () => slider?.removeEventListener("change", set);
  }, []);
  const finger = useFingerOn();
  const pointer = useRef<number>(null);
  useEffect(() => {
    const ended = ({ pointerId }: PointerEvent) => {
      if (pointerId === pointer.current) finger.lifted();
    };
    window.addEventListener("pointerup", ended);
    window.addEventListener("pointercancel", ended);
    return () => {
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
      onChange={(event) => onSlide(Number(event.target.value))}
      onPointerDown={({ button, pointerId }) => {
        if (button !== 0) return;
        pointer.current = pointerId;
        finger.landed();
      }}
      style={look}
    />
  );
}
