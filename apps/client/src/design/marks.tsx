import { memo, type Ref } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import type { Hue, Pen } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Circle, Drawing, Letters, Path, Rect } from "./drawing";
import { icons } from "./icons";
import { type ItemIcon, itemIcons } from "./item-icons";
import type { Mark } from "./mark";
import { type Motion, useMotionTo } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { Picture } from "./picture";
import { Revealed } from "./revealed";
import { tickDrawn } from "./ticking";
import { families, lines, paces, sizes } from "./tokens";
import { fromCorner, saidAsPicture } from "./views";
import { Words } from "./words";

/** Says there's something on an item's page, at the end of its row. */
export function MoreInside() {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  return (
    <View {...saidAsPicture("More inside")} style={styles.more}>
      <Drawing width={grow(13)} height={grow(10)} box={[13, 10]}>
        <Path d="M1 1.5h11M1 5h11M1 8.5h6" stroke={colours.label} strokeWidth={lines.moreInside} />
      </Drawing>
    </View>
  );
}

/** An item's mark, in the colour of the space it's in, as large as in a list or as in front of
 *  its title, or grey once it `isOver`. A ring takes the tick of whoever `tickedBy` says, in the
 *  colour of their pen, as `ticking` draws it. */
export function ItemMark({
  mark,
  hue,
  large = false,
  isOver = false,
  ticking,
  tickedBy,
  ref,
}: {
  mark: Mark;
  hue: Hue;
  large?: boolean;
  isOver?: boolean;
  ticking?: Motion;
  tickedBy?: Pen;
  ref?: Ref<HostInstance>;
}) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const colour = isOver ? colours.past : colours.hues[hue].mark;
  const scale = grow(large ? largePictures : 1);
  return (
    <View ref={ref} style={large ? styles.large : styles.box}>
      {mark.kind === "ring" ? (
        <Ring colour={colour} size={grow(large ? sizes.titleMark : sizes.mark)} />
      ) : null}
      {mark.kind === "ring" && tickedBy && ticking ? (
        <Tick
          colour={colours.pens[tickedBy]}
          size={grow(large ? sizes.titleMark : sizes.mark)}
          ticking={ticking}
        />
      ) : null}
      {mark.kind === "page" ? <Page colour={colour} inside={colours.card} scale={scale} /> : null}
      {mark.kind === "day" ? (
        <Leaf day={mark.day} colour={colour} inside={colours.card} scale={scale} />
      ) : null}
      {mark.kind === "icon" || mark.kind === "habit" || mark.kind === "game" ? (
        <Drawing width={21 * scale} height={21 * scale} box={[24, 24]}>
          <Path d={outlineOf(mark)} stroke={colour} strokeWidth={lines.itemIcon} />
        </Drawing>
      ) : null}
      {mark.kind === "square" ? <KindSquare hue={mark.hue} size={large ? 17 : 14} /> : null}
    </View>
  );
}

function outlineOf(mark: Extract<Mark, { kind: "icon" | "habit" | "game" }>): string {
  if (mark.kind === "game") return icons[mark.icon];
  return mark.kind === "icon" ? itemIcons[mark.icon].outline : icons.habitCheck;
}

/** The ring of a task as small as in a block of the calendar, with the tick of whoever `tickedBy`
 *  says. */
export function BlockRing({
  hue,
  ticking,
  tickedBy,
}: {
  hue: Hue;
  ticking: Motion;
  tickedBy?: Pen;
}) {
  const { colours, grow } = useDesign();
  const size = grow(sizes.blockMark);
  return (
    <View style={{ width: size, height: size }}>
      <Ring colour={colours.hues[hue].mark} inside={colours.card} size={size} line="strong" />
      {tickedBy ? <Tick colour={colours.pens[tickedBy]} size={size} ticking={ticking} /> : null}
    </View>
  );
}

/** What an item that isn't a task is, `colour` all over: a page, or an event once it has a date. */
export function ItemOutline({ is, colour }: { is: "page" | "event"; colour: string }) {
  const { grow } = useDesign();
  const scale = grow(1);
  if (is === "page") return <Page colour={colour} scale={scale} />;
  return <Leaf colour={colour} scale={scale * smallLeaf} />;
}

/** Shows whether what's inside an item is in sight under it, turning over as that changes. */
export function UnfoldMark({ unfolded }: { unfolded: boolean }) {
  const turned = useMotionTo(unfolded ? 1 : 0, paces.unfold);
  return (
    <MovedView motion={turned} look={turnsOver}>
      <Picture icon="unfold" size={18} line="strong" tone="label" />
    </MovedView>
  );
}

/** The initial of someone who's writing, in the colour of their pen. */
export function WriterMark({ name, pen }: { name: string; pen: Pen }) {
  const { colours } = useDesign();
  const styles = useStyles();
  return (
    <View
      {...saidAsPicture(`${name} is writing here`)}
      style={[styles.writer, { backgroundColor: colours.pens[pen] }]}
    >
      <Words kind="writerInitial">{name.charAt(0).toUpperCase()}</Words>
    </View>
  );
}

/** What stands for a space wherever it has a row or a button of its own: the icon someone picked for
 *  it, in its colour, or its tab without one. As large as in a row, as on the strip of a wide screen's
 *  menu, or as where something is sent to a space. */
export function SpaceMark({
  icon,
  hue,
  size = "tall",
}: {
  icon: ItemIcon | null;
  hue: Hue;
  size?: keyof typeof spaceIcons;
}) {
  const { colours, grow } = useDesign();
  if (!icon) return <SpaceTab hue={hue} size={size} />;
  const width = grow(spaceIcons[size]);
  return (
    <Drawing width={width} height={width} box={[24, 24]}>
      <Path
        d={itemIcons[icon].outline}
        stroke={colours.hues[hue].mark}
        strokeWidth={lines.strong}
      />
    </Drawing>
  );
}

/** What stands for a space in a row, with as much room as an item's mark, so that the names of both
 *  line up. */
export function SpaceMarkInRow({ icon, hue }: { icon: ItemIcon | null; hue: Hue }) {
  const styles = useStyles();
  return (
    <View style={styles.box}>
      <SpaceMark icon={icon} hue={hue} />
    </View>
  );
}

const spaceIcons = { strip: 22, tall: 20, large: 24 };

/** The tab of a space, in its colour, as large as where it's used: beside a detail, in the menu, on a
 *  tool, where something is sent to a space, or where its colour is picked. Light when it's
 *  `onInk`. */
export function SpaceTab({
  hue,
  size = "small",
  onInk = false,
}: {
  hue: Hue;
  size?: keyof typeof tabs;
  onInk?: boolean;
}) {
  const { colours } = useDesign();
  const { grow } = useDesign();
  const { width, height, round } = tabs[size];
  const [left, right] = [grow(round), grow(round * 1.6)];
  return (
    <View
      style={{
        width: grow(width),
        height: grow(height),
        borderTopLeftRadius: left,
        borderBottomLeftRadius: left,
        borderTopRightRadius: right,
        borderBottomRightRadius: right,
        backgroundColor: onInk ? colours.onInk : colours.hues[hue].own,
      }}
    />
  );
}

const tabs = {
  strip: { width: 13, height: 20, round: 1.5 },
  small: { width: 7, height: 11, round: 1.5 },
  tall: { width: 12, height: 18, round: 1.5 },
  tool: { width: 10, height: 15, round: 1.5 },
  large: { width: 17, height: 25, round: 2 },
  swatch: { width: 18, height: 27, round: 1.5 },
};

/** How wide the small tab in front of a space's name is, in points. */
export const smallTab = tabs.small.width;

/** How wide the small arrow of what people change outside Foyer is, in points. */
export const outsideArrow = 11;

/** The small arrow of what people change outside Foyer, in the colour `tone` names. */
export function OutsideArrow({ tone }: { tone: "ink" | "strong" | "label" }) {
  const { colours, grow } = useDesign();
  return (
    <Drawing width={grow(outsideArrow)} height={grow(outsideArrow)} box={[12, 12]}>
      <Path d="M4 2.5h5.5V8M9.3 2.7L2.5 9.5" stroke={colours[tone]} strokeWidth={lines.outside} />
    </Drawing>
  );
}

/** The square of a kind of the Budget, in its colour, `size` points wide. */
export const KindSquare = memo(function KindSquare({
  hue,
  size,
}: {
  hue: Hue;
  size: 11 | 14 | 15 | 17;
}) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const side = { width: grow(size), height: grow(size) };
  return <View style={[styles.square, side, { backgroundColor: colours.hues[hue].own }]} />;
});

const turnsOver = { turn: track(0, 180) };
const largePictures = 1.2;
const smallLeaf = 0.86;
const tickBox = { width: 28, height: 24 };
const tickOutline = "M6.2 13.1 C7.6 14.2 9 16.3 10.1 18.2 C12.6 12.3 17.2 6 23.4 1.9";

function Ring({
  colour,
  inside,
  size,
  line = "mark",
}: {
  colour: string;
  inside?: string;
  size: number;
  line?: "mark" | "strong";
}) {
  return (
    <Drawing width={size} height={size} box={[22, 22]}>
      <Circle cx="11" cy="11" r="10" fill={inside} stroke={colour} strokeWidth={lines[line]} />
    </Drawing>
  );
}

function Tick({ colour, size, ticking }: { colour: string; size: number; ticking: Motion }) {
  const styles = useStyles();
  const scale = size / 22;
  return (
    <Revealed motion={ticking} shown={tickDrawn} width={tickBox.width * scale} style={styles.tick}>
      <Drawing
        width={tickBox.width * scale}
        height={tickBox.height * scale}
        box={[tickBox.width, tickBox.height]}
      >
        <Path d={tickOutline} stroke={colour} strokeWidth={lines.tick} />
      </Drawing>
    </Revealed>
  );
}

function Page({ colour, inside, scale }: { colour: string; inside?: string; scale: number }) {
  return (
    <Drawing width={15 * scale} height={18 * scale} box={[15, 18]}>
      <Path
        d="M2.5 1h6.8L14 5.7V15.5A1.5 1.5 0 0 1 12.5 17h-10A1.5 1.5 0 0 1 1 15.5v-13A1.5 1.5 0 0 1 2.5 1z"
        fill={inside}
        stroke={colour}
        strokeWidth={lines.page}
      />
      <Path d="M9 1.3V6h4.7" stroke={colour} strokeWidth={lines.fold} />
    </Drawing>
  );
}

function Leaf({
  day,
  colour,
  inside,
  scale,
}: {
  day?: number;
  colour: string;
  inside?: string;
  scale: number;
}) {
  return (
    <Drawing width={20 * scale} height={21 * scale} box={[20, 21]}>
      <Rect
        x="1"
        y="2.5"
        width="18"
        height="17.5"
        rx="3"
        fill={inside}
        stroke={colour}
        strokeWidth={lines.leaf}
      />
      <Path d="M1 7V5.5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3V7z" fill={colour} />
      <Path d="M6 1v2.5M14 1v2.5" stroke={colour} strokeWidth={lines.leafRings} />
      {day === undefined ? null : (
        <Letters
          x="10"
          y="16.8"
          textAnchor="middle"
          fontFamily={families.gabarito}
          fontSize="10.5"
          fontWeight="700"
          fill={colour}
        >
          {day}
        </Letters>
      )}
    </Drawing>
  );
}

const useStyles = stylesFrom(({ sizes, grow }) => ({
  box: { width: sizes.mark, height: sizes.mark, ...centred, ...fromCorner },
  large: { width: sizes.titleMark, height: sizes.titleMark, ...centred, ...fromCorner },
  square: { borderRadius: grow(4), opacity: 0.82 },
  more: { height: sizes.mark, justifyContent: "center", marginRight: grow(2) },
  writer: {
    width: grow(22),
    height: grow(22),
    borderRadius: grow(11),
    alignItems: "center",
  },
  tick: { left: 0, top: 0 },
}));

const centred = StyleSheet.flatten({ alignItems: "center", justifyContent: "center" } as const);
