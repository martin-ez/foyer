import { type ReactNode, use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import type { Hue, Pen } from "../design/colours";
import { stylesFrom } from "../design/design";
import { ItemName } from "../design/item-name";
import type { Mark } from "../design/mark";
import { ItemMark, SpaceTab } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { useTicking } from "../design/ticking";
import { opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import type { Details } from "./details";
import { useFrame } from "./frame-context";
import { PagePartsContext } from "./parts";
import { TickButton } from "./tick-button";

/** An item in a list. A tap on it opens its page, which grows from here, and a tap on a task's ring
 *  ticks it. `place` tells it apart when the same item is on a page twice, and `way` says how its
 *  page is above this one: from its row, or by a link to where it lives. */
export function ItemRow({
  id,
  place = id,
  name,
  hue,
  mark,
  tickedBy,
  onTick,
  details,
  aside,
  way = "row",
  onOpen,
}: {
  id: string;
  place?: string;
  name: string;
  hue: Hue;
  mark: Mark;
  tickedBy?: Pen;
  onTick?: () => void;
  details?: Details;
  /** What's at the end of the row, such as an amount. */
  aside?: ReactNode;
  way?: "row" | "link";
  /** Opens the page some other way than over this one, as search does. */
  onOpen?: () => void;
}) {
  const { places, prepare } = useFrame();
  const { rows } = use(PagePartsContext);
  const styles = useStyles();
  const ticking = useTicking(tickedBy !== undefined);
  const row = useRef<HostInstance>(null);
  const opens = useRef<HostInstance>(null);
  const markView = useRef<HostInstance>(null);
  const nameView = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const element = (view: HostInstance | null) => view && elementOf(view);
    rows.set(place, {
      id,
      row: element(row.current),
      opens: element(opens.current),
      mark: element(markView.current),
      name: element(nameView.current),
    });
    return () => {
      rows.delete(place);
    };
  }, [rows, place, id]);
  const ticked = tickedBy ? { tickedBy } : {};
  const open = onOpen ?? (() => places.open(id, way, place));
  return (
    <View ref={row}>
      <Pressable
        ref={opens}
        role="link"
        onPressIn={onOpen ? undefined : () => prepare(id, way)}
        onPress={open}
        {...opensWithEnter(open)}
        style={styles.row}
      >
        <ItemMark ref={markView} mark={mark} hue={hue} ticking={ticking.motion} {...ticked} />
        <View style={styles.words}>
          <ItemName ref={nameView} name={name} kind="item" ticking={ticking} {...ticked} />
          {details ? <DetailsLine {...details} /> : null}
        </View>
        {aside}
      </Pressable>
      {onTick ? (
        <TickButton
          name={name}
          ticked={tickedBy !== undefined}
          onPress={onTick}
          style={styles.tick}
        />
      ) : null}
    </View>
  );
}

/** A row of something to tick off that has no page of its own, with what's under its words. */
export function TickedRow({
  name,
  hue,
  tickedBy,
  onTick,
  details,
}: {
  name: string;
  hue: Hue;
  tickedBy?: Pen;
  onTick: () => void;
  details: Details;
}) {
  const styles = useStyles();
  const ticking = useTicking(tickedBy !== undefined);
  const ticked = tickedBy ? { tickedBy } : {};
  return (
    <View role="listitem">
      <View style={styles.row}>
        <ItemMark mark={{ kind: "ring" }} hue={hue} ticking={ticking.motion} {...ticked} />
        <View style={styles.words}>
          <ItemName name={name} kind="item" ticking={ticking} {...ticked} />
          <DetailsLine {...details} />
        </View>
      </View>
      <TickButton
        name={name}
        ticked={tickedBy !== undefined}
        onPress={onTick}
        style={styles.tick}
      />
    </View>
  );
}

/** A space in a list, by its tab and what it `says` of who sees it. */
export function SpaceRow({
  name,
  hue,
  says,
  onOpen,
}: {
  name: string;
  hue: Hue;
  says: string;
  onOpen: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable role="link" onPress={onOpen} {...opensWithEnter(onOpen)} style={styles.row}>
      <View style={styles.tab}>
        <SpaceTab hue={hue} size="tall" />
      </View>
      <View style={styles.words}>
        <Words kind="item">{name}</Words>
        <Words kind="detail">{says}</Words>
      </View>
    </Pressable>
  );
}

/** The line under an item's name, or nothing when there's nothing to say. */
export function DetailsLine({ when, late = false, space }: Details) {
  const styles = useStyles();
  if (!when && !space) return null;
  return (
    <View style={styles.details}>
      {when ? (
        <Words kind="detail">
          <Words kind="detail" tone={late ? "red" : "label"}>
            {when}
          </Words>
          {space ? "  ·" : null}
        </Words>
      ) : null}
      {space ? (
        <View style={styles.space}>
          <SpaceTab hue={space.hue} />
          <Words kind="detail" numberOfLines={1} style={styles.spaceName}>
            {space.name}
          </Words>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.mark,
    paddingVertical: spacing.row,
    paddingHorizontal: spacing.page,
  },
  tab: {
    width: sizes.mark,
    height: sizes.mark,
    alignItems: "center",
    justifyContent: "center",
  },
  words: { flex: 1, minWidth: 0 },
  details: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.close,
  },
  space: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
  },
  spaceName: { flexShrink: 1 },
  tick: { left: spacing.page - grow(11), top: spacing.row - grow(11) },
}));
