import { type ReactNode, use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import type { Hue, Pen } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { Dotted } from "../design/dotted";
import type { ItemIcon } from "../design/item-icons";
import { ItemName } from "../design/item-name";
import type { Mark } from "../design/mark";
import { MarkedWords } from "../design/marked-words";
import { ItemMark, SpaceMarkInRow, SpaceTab, smallTab } from "../design/marks";
import { elementOf } from "../design/moved-view";
import { useTicking } from "../design/ticking";
import { opensWithEnter } from "../design/views";
import { SetToFit, useFit, WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import type { Details } from "./details";
import { useFrame } from "./frame-context";
import type { Stretch } from "./library";
import { PagePartsContext } from "./parts";
import { TickButton } from "./tick-button";

/** An item in a list. A tap on it opens its page, which grows from here, and a tap on a task's ring
 *  ticks it. `place` tells it apart when the same item is on a page twice, and `way` says how its
 *  page is above this one: as one it holds, or as one that a list of a day only shows. */
export function ItemRow({
  id,
  place = id,
  isShownAgain = false,
  name,
  hue,
  mark,
  tickedBy,
  onTick,
  details,
  marked,
  said,
  aside,
  way = "row",
  onOpen,
}: {
  id: string;
  place?: string;
  /** Whether the item's own row on the page is another. */
  isShownAgain?: boolean;
  name: string;
  hue: Hue;
  mark: Mark;
  tickedBy?: Pen;
  onTick?: () => void;
  details?: Details;
  /** The part of its name someone searched for, and what the line inside it that search found
   *  says. */
  marked?: Stretch | undefined;
  said?: Said | undefined;
  /** What's at the end of the row, such as an amount. */
  aside?: ReactNode;
  way?: "row" | "listed";
  /** Opens the page some other way than over this one, as search does. */
  onOpen?: () => void;
}) {
  const { open: openPage, prepare } = useFrame();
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
      isShownAgain,
    });
    return () => {
      rows.delete(place);
    };
  }, [rows, place, id, isShownAgain]);
  const ticked = tickedBy ? { tickedBy } : {};
  const open = onOpen ?? (() => openPage(id, way, place));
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
          <WholeWords words={name} kind="item">
            {(shown) => (
              <ItemName
                ref={nameView}
                name={shown}
                kind="item"
                marked={shown === name ? marked : undefined}
                ticking={ticking}
                {...ticked}
              />
            )}
          </WholeWords>
          {said?.words ? <SaidLine {...said} /> : null}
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
          <WholeWords words={name} kind="item">
            {(shown) => <ItemName name={shown} kind="item" ticking={ticking} {...ticked} />}
          </WholeWords>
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

/** A space in a list, by its icon or its tab, what it `says` of who sees it, and what's at the end of
 *  its row. */
export function SpaceRow({
  name,
  hue,
  icon,
  says,
  marked,
  said,
  aside,
  onOpen,
}: {
  name: string;
  hue: Hue;
  icon: ItemIcon | null;
  says: string;
  marked?: Stretch | undefined;
  said?: Said | undefined;
  aside?: ReactNode;
  onOpen: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable role="link" onPress={onOpen} {...opensWithEnter(onOpen)} style={styles.row}>
      <SpaceMarkInRow icon={icon} hue={hue} />
      <View style={styles.words}>
        <WholeWords words={name} kind="item">
          {(shown) => (
            <Words kind="item">
              <MarkedWords words={shown} marked={shown === name ? marked : undefined} />
            </Words>
          )}
        </WholeWords>
        {said?.words ? <SaidLine {...said} /> : null}
        <Words kind="detail">{says}</Words>
      </View>
      {aside}
    </Pressable>
  );
}

type Said = { words: string; at?: Stretch };

function SaidLine({ words, at }: Said) {
  return (
    <Words kind="said">
      <MarkedWords words={words} marked={at} />
    </Words>
  );
}

/** The line under an item's name, paler once it `isOver`, or nothing when there's nothing to say.
 *  When it is and where it lives each break only between words, in letters small enough for that. */
export function DetailsLine({
  when,
  often,
  late = false,
  space,
  spaceFirst = false,
  isOver = false,
}: Details & { isOver?: boolean }) {
  const { grow, spacing } = useDesign();
  const styles = useStyles();
  const line = useRef<HostInstance>(null);
  const dates = [when, often].flatMap((words) => (words ? [words] : []));
  const ofDates = useFit(line, dates.join(" "), "detail");
  const ofSpace = useFit(line, space?.name ?? "", "detail", grow(smallTab) + spacing.close);
  if (dates.length === 0 && !space) return null;
  const look = () => {
    ofDates.look();
    ofSpace.look();
  };
  const usual = isOver ? "past" : "label";
  const tone = late ? "red" : usual;
  const date =
    dates.length > 0 ? (
      <Dotted kind="detail" tone={tone}>
        {dates.map((words) => (
          <SetToFit key={words} words={words} kind="detail" fit={ofDates.fit}>
            {(shown) => (
              <Words kind="detail" tone={tone}>
                {shown}
              </Words>
            )}
          </SetToFit>
        ))}
      </Dotted>
    ) : null;
  const lives = space ? (
    <View style={styles.space}>
      <SpaceTab hue={space.hue} />
      <SetToFit words={space.name} kind="detail" fit={ofSpace.fit}>
        {(shown) => (
          <Words kind="detail" tone={usual} numberOfLines={1} style={styles.spaceName}>
            {shown}
          </Words>
        )}
      </SetToFit>
    </View>
  ) : null;
  return (
    <Dotted ref={line} onLayout={look} kind="detail" room={spacing.close}>
      {spaceFirst ? lives : date}
      {spaceFirst ? date : lives}
    </Dotted>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.mark,
    paddingVertical: spacing.row,
    paddingHorizontal: spacing.page,
  },
  words: { flex: 1, minWidth: 0 },
  space: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
  },
  spaceName: { flexShrink: 1 },
  tick: { left: spacing.page - grow(11), top: spacing.row - grow(11) },
}));
