import { linkAlone } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { useEffect } from "react";
import { useWindowDimensions, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { ItemMark, SpaceMarkInRow } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { useTicking } from "../design/ticking";
import type { TextKind } from "../design/tokens";
import { clipped } from "../design/views";
import { Words } from "../design/words";
import { fitOf } from "../frame/columns";
import { useClock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { iconOf, itemFacts } from "../household/item-facts";
import { Photo } from "../pictures/photo";
import { pictureOf } from "../pictures/picture-of";
import { useEditor } from "../writing/editor-context";
import type { Held } from "./holding";
import { useHolding } from "./holding-context";

const headings: Partial<Record<LineKind, TextKind>> = {
  [LineKind.HEADING]: "heading",
  [LineKind.SMALL_HEADING]: "smallHeading",
};

/** The row someone holds, lifted off the page and leaning under their finger, with how many others
 *  come along. */
export function HeldCard({ held }: { held: Held }) {
  const { views } = useHolding();
  const { moves } = useEditor();
  const household = useHousehold();
  const clock = useClock();
  const styles = useStyles();
  const { sizes } = useDesign();
  const isWide = fitOf(useWindowDimensions().width) > 1;
  const { id, ids, paper } = held;
  const row = useView((view) => {
    const line = view.rows.line.get(id);
    const item = view.item((line && linkAlone(line)) ?? id);
    const hasMarks = paper.rules === null || item?.habit !== undefined;
    return {
      hasMarks,
      isItem: item !== undefined,
      isSpace: item?.space !== undefined,
      icon: item ? iconOf(item) : null,
      item: item && hasMarks ? itemFacts(view, item, { clock, since: paper.since }) : null,
      kind: line?.kind ?? null,
      picture: line ? pictureOf(line) : null,
    };
  });
  useEffect(() => {
    return () => {
      views.card = null;
    };
  }, [views]);
  const tickedBy = row.item?.tickedBy ? household.penOf(row.item.tickedBy) : null;
  const ticking = useTicking(tickedBy !== null);
  const ofLine = headings[row.kind ?? LineKind.TEXT] ?? "text";
  const kind: TextKind = row.isItem ? "item" : row.hasMarks ? ofLine : "smallHeading";
  return (
    <View
      ref={(view) => {
        views.card = view && elementOf(view);
      }}
      aria-hidden
      style={[styles.card, isWide && styles.carried]}
    >
      {row.item && row.isSpace ? (
        <SpaceMarkInRow icon={row.icon} hue={row.item.hue} />
      ) : row.item ? (
        <ItemMark
          mark={row.item.mark}
          hue={row.item.hue}
          ticking={ticking.motion}
          {...(tickedBy ? { tickedBy } : {})}
        />
      ) : null}
      {row.picture ? (
        <View style={[styles.picture, clipped]}>
          <Photo picture={row.picture} width={sizes.touch} ahead />
        </View>
      ) : null}
      {row.kind === LineKind.BULLET ? <Words kind="text">•</Words> : null}
      <Words kind={kind} tone={tickedBy ? "label" : "ink"} numberOfLines={1} style={styles.name}>
        {moves.nameOf(id)}
      </Words>
      {ids.length > 1 ? <Words kind="besideTitle">{`+${ids.length - 1}`}</Words> : null}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, sizes, spacing }) => ({
  card: {
    position: "absolute",
    left: spacing.beside,
    top: 0,
    width: grow(330),
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    paddingVertical: spacing.mark,
    paddingHorizontal: spacing.edge,
    borderRadius: radii.message,
    backgroundColor: colours.card,
    boxShadow: `0 ${grow(14)}px ${grow(28)}px ${grow(-8)}px ${colours.heldShadow}, 0 ${grow(2)}px ${grow(5)}px ${colours.closeShadow}`,
    opacity: 0,
    pointerEvents: "none",
  },
  carried: {
    left: 0,
    width: grow(300),
    paddingVertical: spacing.mark,
    paddingHorizontal: grow(14),
    transformOrigin: "top left",
  },
  picture: { width: sizes.touch, height: sizes.touch, borderRadius: radii.openedPicture },
  name: { flex: 1, minWidth: 0 },
}));
