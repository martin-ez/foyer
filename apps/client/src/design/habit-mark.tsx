import type { Ref } from "react";
import { type HostInstance, View } from "react-native";
import type { Hue, Pen } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Drawing, Path } from "./drawing";
import { icons } from "./icons";
import { type ItemIcon, itemIcons } from "./item-icons";
import { useMotionTo } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { Revealed } from "./revealed";
import { tickDrawn, useTicking } from "./ticking";
import { lines, paces } from "./tokens";

/** The mark of a habit, which ticks it: a ring around its icon, or once it's done, two dabs of its
 *  colour under the icon, whose shapes its `id` decides, and the tick of whoever did it. */
export function HabitMark({
  id,
  icon,
  hue,
  tickedBy,
  ref,
}: {
  id: string;
  icon: ItemIcon | null;
  hue: Hue;
  tickedBy: Pen | null;
  ref?: Ref<HostInstance>;
}) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const isDone = tickedBy !== null;
  const painted = useMotionTo(isDone ? 1 : 0, paces.habit);
  const ticking = useTicking(isDone);
  const { mark, own } = colours.hues[hue];
  const first = id.charCodeAt(id.length - 1) % dabs.length;
  const outline = icon ? itemIcons[icon].outline : icons.habitCheck;
  return (
    <View ref={ref} style={[styles.mark, { borderColor: isDone ? "transparent" : mark }]}>
      <MovedView motion={painted} look={comesIn} style={styles.dabs}>
        <Drawing width={grow(dabSize)} height={grow(dabSize)} box={[12, 12]}>
          <Path d={dabs[first]} fill={own} opacity={0.34} />
          <Path d={dabs[(first + 1) % dabs.length]} fill={own} opacity={0.3} />
        </Drawing>
      </MovedView>
      <View>
        <Drawing width={grow(iconSize)} height={grow(iconSize)} box={[24, 24]}>
          <Path d={outline} stroke={isDone ? colours.ink : mark} strokeWidth={lines.itemIcon} />
        </Drawing>
      </View>
      {tickedBy ? (
        <Revealed
          motion={ticking.motion}
          shown={tickDrawn}
          width={grow(tickSize)}
          style={styles.tick}
        >
          <Drawing width={grow(tickSize)} height={grow(tickSize)} box={[24, 24]}>
            <Path
              d={icons.habitDone}
              stroke={colours.pens[tickedBy]}
              strokeWidth={lines.habitTick}
            />
          </Drawing>
        </Revealed>
      ) : null}
    </View>
  );
}

const [iconSize, dabSize, tickSize] = [21, 48, 25];

const comesIn = { scale: track(0.5, 1), opacity: track(0, 1) };

const dabs = [
  "M6 1.3C8.7 1.1 10.7 3 10.6 5.8C10.7 8.7 8.9 10.6 6.2 10.7C3.2 10.9 1.3 8.8 1.4 6.1C1.3 3.4 3.3 1.5 6 1.3z",
  "M5.5 1.6C8 .8 10.4 2.6 10.8 5.2C11 8.2 9.3 10.9 6.5 10.6C3.6 10.8 1.1 9.3 1.3 6.5C1.2 4 2.9 2.2 5.5 1.6z",
  "M6.5 1.2C9 1.5 10.5 3.7 10.5 6.2C10.3 9 8.2 10.5 5.7 10.8C3 10.5 1.2 8.3 1.5 5.7C1.9 3 3.9 1.1 6.5 1.2z",
];

const useStyles = stylesFrom(({ grow, lines, sizes }) => ({
  mark: {
    width: sizes.habitMark,
    height: sizes.habitMark,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: lines.strong,
    borderRadius: sizes.habitMark / 2,
  },
  dabs: { position: "absolute", left: grow(-6), top: grow(-6) },
  tick: { left: "auto", right: grow(-7), bottom: grow(-5), height: grow(tickSize) },
}));
