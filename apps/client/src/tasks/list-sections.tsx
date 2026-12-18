import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  memo,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMinute } from "../calendar/use-minute";
import { reducingMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import { Picture } from "../design/pictures";
import { clipped, text } from "../design/styles";
import {
  colours,
  listLooks,
  listText,
  sizes,
  spacing,
  textStyle,
  travelPace,
} from "../design/tokens";
import { spokenNote, titleOf } from "../notebook/notes";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { useToday } from "../shell/today";
import { type ListSection, onFoldsChanged, openSection, openSectionsOf, sectionKey } from "./folds";
import { KindMark, SecondLine } from "./list-row";
import { eventsOfSpace, notesOfSpace } from "./notes-and-events";
import { type RowDetail, rowDetails, shortDay } from "./row-details";

/** The sections that end a space's list, read only: the notes of the space `spaceId` and its
 *  events not yet ended, each folded with a count until opened on this device, and hidden while
 *  empty. A menu or a task lifted from the lines above passes over them. */
export const ListSections = memo(function ListSections({ spaceId }: { spaceId: string }) {
  const { state, member } = useHousehold();
  const open = useOpenItem();
  const today = useToday();
  const now = useMinute();
  const opened = useSyncExternalStore(onFoldsChanged, () => openSectionsOf(member.id));
  const { items, pages } = state;
  const notes = useMemo(
    () => notesOfSpace(spaceId, items.values(), pages.values()),
    [spaceId, items, pages],
  );
  const events = useMemo(() => eventsOfSpace(spaceId, items.values(), now), [spaceId, items, now]);
  if (notes.length === 0 && events.length === 0) return null;

  const section = (name: ListSection, title: string, rows: readonly SectionRowOf[]) => {
    if (rows.length === 0) return null;
    const key = sectionKey(spaceId, name);
    const isOpen = opened.has(key);
    return (
      <Section
        title={title}
        count={rows.length}
        open={isOpen}
        onFold={() => openSection(member.id, key, !isOpen)}
      >
        {rows.map((row) => (
          <SectionRow key={row.item.id} row={row} onOpen={() => open(row.item.id)} />
        ))}
      </Section>
    );
  };
  return (
    <View style={styles.sections}>
      {section(
        "notes",
        "Notes",
        notes.map(({ note, pages, changedAt }) => ({
          item: note,
          title: titleOf(note),
          said: spokenNote(note),
          details: [
            { text: pages === 1 ? "1 page" : `${pages} pages` },
            { text: `changed ${changedOn(changedAt, today)}` },
          ],
        })),
      )}
      {section(
        "events",
        "Events",
        events.map(({ event, repeats }) => ({
          item: event,
          title: event.title,
          said: `Event: ${event.title}`,
          details: [...rowDetails(event, { today }), ...(repeats ? [{ text: "Repeats" }] : [])],
        })),
      )}
    </View>
  );
});

type SectionRowOf = {
  item: Item;
  title: string;
  said: string;
  details: readonly RowDetail[];
};

function changedOn(at: number, today: string): string {
  const day = new Date(at);
  const date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
  return date === today ? "today" : shortDay(date);
}

function pad(number: number): string {
  return String(number).padStart(2, "0");
}

/** A section's head, its title with a › while it's folded and a ⌄ while it's open, and how many
 *  rows it holds, which opens or folds it; then its rows while it's open, which come out from
 *  under the head as a heading's lines do, and tuck back under it as it folds. */
function Section({
  title,
  count,
  open,
  onFold,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onFold: () => void;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(open);
  const [showing] = useState(() => new Motion(open ? 1 : 0));
  const [height, setHeight] = useState(0);
  const arriving = useRef(false);
  if (open && !shown) {
    arriving.current = true;
    setShown(true);
  }
  const was = useRef(open);
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (open) {
      if (!arriving.current) showing.to(1, travelPace("in", reducingMotion()));
      return;
    }
    showing.to(0, travelPace("out", reducingMotion()), ({ finished }) => {
      if (!finished) return;
      setShown(false);
      setHeight(0);
    });
  }, [open, showing]);
  useLayoutEffect(() => {
    if (!arriving.current || height === 0) return;
    arriving.current = false;
    showing.to(1, travelPace("in", reducingMotion()));
  }, [height, showing]);

  const tucked = reducingMotion() ? 0 : -height;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${open ? "Fold" : "Unfold"} ${title}, ${count}`}
        aria-expanded={open}
        onPress={onFold}
        style={styles.head}
      >
        <Text style={styles.title}>{title}</Text>
        <View style={[styles.chevron, open ? null : styles.turned]}>
          <Picture picture="down" size={sizes.mark.small} colour={colours.faint} />
        </View>
        <Text style={[text.detail, styles.count]}>{count}</Text>
      </Pressable>
      {shown ? (
        <View style={clipped}>
          <MovedView
            motion={showing}
            look={{
              opacity: { at: [0, 1], is: [0, 1] },
              translateY: { at: [0, 1], is: [tucked, 0] },
            }}
          >
            <View onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
              {children}
            </View>
          </MovedView>
        </View>
      ) : null}
    </View>
  );
}

/** A note or an event in a section: its kind's mark, its title, and its second line, which opens
 *  it when tapped. */
function SectionRow({ row, onOpen }: { row: SectionRowOf; onOpen: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[row.said, ...row.details.map(({ text: said }) => said)].join(", ")}
      accessibilityHint="Opens it"
      onPress={onOpen}
      style={styles.row}
    >
      <View style={styles.mark}>
        <KindMark kind={row.item.kind === ItemKind.NOTE ? ItemKind.NOTE : ItemKind.EVENT} />
      </View>
      <View style={styles.words}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {row.title}
        </Text>
        <SecondLine details={row.details} />
      </View>
    </Pressable>
  );
}

const rowLook = listLooks.item.look;
const rowLineHeight = Math.round(rowLook.size * (rowLook.lineHeight ?? 1));

const styles = StyleSheet.create({
  sections: { paddingTop: spacing.small, zIndex: -1 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    minHeight: sizes.touchTarget,
  },
  title: textStyle(listLooks.heading3.look),
  chevron: {
    width: sizes.mark.medium,
    height: sizes.mark.medium,
    marginLeft: spacing.extraSmall / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  turned: { transform: [{ rotate: "-90deg" }] },
  count: { marginLeft: spacing.small },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingTop: listLooks.item.above,
    paddingBottom: listLooks.item.below,
  },
  mark: { width: listText.step, height: rowLineHeight, justifyContent: "center" },
  words: { flex: 1, minWidth: 0 },
  rowTitle: textStyle(rowLook),
});
