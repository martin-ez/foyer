import { type Ref, useMemo } from "react";
import { type HostInstance, View } from "react-native";
import type { Hue, Pen } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Drawing, Path } from "./drawing";
import { dabBox, dabOutlines } from "./habit-dab";
import { icons } from "./icons";
import { type ItemIcon, itemIcons } from "./item-icons";
import { useMotionTo } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { PenTick } from "./pen-tick";
import { lines, paces, watercolour } from "./tokens";

const { least, most, richest, outline: outlined } = watercolour.habit.dab;

/** The mark of a habit, which ticks it: a ring around its icon, or once it's done, a dab of its colour
 *  under the icon, and the tick of whoever did it. The dab is a few see-through coats, whose shapes
 *  the habit's `id` decides, and which get richer as its `number` gets higher. */
export function HabitMark({
  id,
  icon,
  hue,
  number,
  tickedBy,
  ref,
}: {
  id: string;
  icon: ItemIcon | null;
  hue: Hue;
  number: number;
  tickedBy: Pen | null;
  ref?: Ref<HostInstance>;
}) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const isDone = tickedBy !== null;
  const painted = useMotionTo(isDone ? 1 : 0, paces.habit);
  const { mark, own } = colours.hues[hue];
  const coats = useMemo(() => dabOutlines(id), [id]);
  const opacity = least + (most - least) * Math.min(1, number / richest);
  const outline = icon ? itemIcons[icon].outline : icons.habitCheck;
  return (
    <View ref={ref} style={[styles.mark, { borderColor: isDone ? "transparent" : mark }]}>
      <MovedView motion={painted} look={comesIn} style={styles.dabs}>
        <Drawing width={grow(dabSize)} height={grow(dabSize)} box={[dabBox, dabBox]}>
          {coats.map((coat, index) => (
            <Path
              key={coat}
              d={coat}
              fill={own}
              fillOpacity={opacity}
              {...(index === 1
                ? { ...inOutline, stroke: own, strokeOpacity: opacity * outlined }
                : {})}
            />
          ))}
        </Drawing>
      </MovedView>
      <View>
        <Drawing width={grow(iconSize)} height={grow(iconSize)} box={[24, 24]}>
          <Path d={outline} stroke={isDone ? colours.ink : mark} strokeWidth={lines.itemIcon} />
        </Drawing>
      </View>
      <PenTick tickedBy={tickedBy} size={25} line="habitTick" past={{ right: 7, bottom: 5 }} />
    </View>
  );
}

const [iconSize, dabSize] = [21, 48];

const comesIn = { scale: track(0.5, 1), opacity: track(0, 1) };

const inOutline = { strokeWidth: lines.habitDab };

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
}));
