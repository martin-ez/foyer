import { useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { SpaceTab } from "../design/marks";
import { moveOnce } from "../design/motion";
import { track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import { useFrame } from "./frame-context";
import type { MenuSpace } from "./library";
import type { usePlaces } from "./menu-list";
import { MenuRow } from "./menu-row";
import { followOrder } from "./ordering";

/** The household's spaces in the menu. Someone who rests a finger on one of theirs can drag it to
 *  another place among them, which only changes their own menu. */
export function MenuSpaces({
  spaces,
  brief,
  place,
}: {
  spaces: MenuSpace[];
  brief: boolean;
  place: ReturnType<typeof usePlaces>;
}) {
  const { library } = useFrame();
  const { scale } = useDesign();
  const styles = useStyles();
  const [held, setHeld] = useState<string | null>(null);
  const list = useRef<HTMLElement>(null);
  const rows = useRef(new Map<string, HTMLElement>()).current;
  const tops = useRef<ReadonlyMap<string, number>>(null);
  const ids = spaces.filter(({ stays }) => !stays).map(({ id }) => id);
  const order = useRef(ids);
  order.current = ids;
  const glide = useRef(() => {
    const before = tops.current;
    tops.current = null;
    for (const [id, row] of rows) {
      const from = before?.get(id);
      row.style.transform = "";
      const by = (from ?? 0) - row.getBoundingClientRect().top;
      if (from === undefined || Math.abs(by) < 1 || movesAreInstant()) continue;
      moveOnce(row, paces.row, { translateY: track(by, 0) });
    }
  }).current;
  useLayoutEffect(() => {
    if (!list.current) return;
    return followOrder({
      list: list.current,
      rows,
      scale,
      ids: () => order.current,
      holds: setHeld,
      dropped: (id, after, were) => {
        tops.current = were;
        const isMoved = after !== undefined && library.orderSpace(id, after);
        if (!isMoved) glide();
      },
    });
  }, [rows, scale, library, glide]);
  const shown = ids.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs when the order changes.
  useLayoutEffect(() => {
    if (tops.current) glide();
  }, [shown]);
  return (
    <View
      ref={(view) => {
        list.current = view && elementOf(view);
      }}
    >
      {spaces.map(({ id, name, hue, mine, stays }) => (
        <View
          key={id}
          ref={(view) => {
            if (view && !stays) rows.set(id, elementOf(view));
            else rows.delete(id);
          }}
          style={id === held && styles.held}
        >
          <MenuRow
            icon={<SpaceTab hue={hue} size="tall" />}
            name={name}
            {...(mine ? { note: "Only you", brief } : {})}
            {...place(id)}
          />
        </View>
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii }) => ({
  held: {
    borderRadius: radii.row,
    backgroundColor: colours.card,
    boxShadow: `0 ${grow(6)}px ${grow(20)}px ${grow(-6)}px ${colours.shadow}, 0 1px 3px ${colours.closeShadow}`,
  },
}));
