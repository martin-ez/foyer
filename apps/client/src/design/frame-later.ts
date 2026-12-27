import { useEffect, useState } from "react";

/** `value` once the frame it's new in has been shown, so that what takes long to draw doesn't hold up
 *  what answers a tap. It's null until then, and as soon as `value` is. */
export function useFrameLater<T extends object>(value: T | null): T | null {
  const [shown, setShown] = useState<T | null>(null);
  useEffect(() => {
    if (value) return afterThisFrame(() => setShown(value));
  }, [value]);
  return shown === value ? value : null;
}

function afterThisFrame(work: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(work);
  });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}
