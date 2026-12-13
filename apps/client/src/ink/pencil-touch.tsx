import { type ReactNode, type RefObject, useMemo, useRef } from "react";
import { StyleSheet, type ViewProps } from "react-native";
import { PencilTouchView } from "../../modules/foyer-ink";

/** Whether the latest touch on a view began with the Pencil, in `pencil`. The view takes `holder`'s
 *  props and holds `sensor`, which hears each touch as it begins. */
export type PencilTouch = {
  pencil: RefObject<boolean>;
  holder: Pick<ViewProps, "collapsable" | "onPointerDown">;
  sensor: ReactNode;
};

/** Follows whether the latest touch on a view began with the Pencil, such as to keep the Pencil
 *  from pulling what a finger pulls. */
export function usePencilTouch(): PencilTouch {
  const pencil = useRef(false);
  return useMemo(
    () => ({
      pencil,
      holder: { collapsable: false },
      sensor: (
        <PencilTouchView
          style={StyleSheet.absoluteFill}
          onTouch={({ nativeEvent }) => {
            pencil.current = nativeEvent.pencil;
          }}
        />
      ),
    }),
    [],
  );
}
