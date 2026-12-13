import { useMemo, useRef } from "react";
import type { PencilTouch } from "./pencil-touch";

/** Follows whether the latest touch on a view began with a pen, which the web tells the view as
 *  the pointer goes down, so there's no sensor. */
export function usePencilTouch(): PencilTouch {
  const pencil = useRef(false);
  return useMemo(
    () => ({
      pencil,
      holder: {
        onPointerDown: ({ nativeEvent }) => {
          pencil.current = nativeEvent.pointerType === "pen";
        },
      },
      sensor: null,
    }),
    [],
  );
}
