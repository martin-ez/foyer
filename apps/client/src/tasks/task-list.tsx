import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Animated, type HostInstance, StyleSheet, Text, View } from "react-native";
import { describeAmount, isBill } from "../budget/bills";
import { LandsHere } from "../capture/landings";
import { useCarrying } from "../cards/space-tray";
import { inside } from "../cards/tray";
import { feel, moveAt, useReduceMotion } from "../design/motion";
import { text } from "../design/styles";
import { colours, paces, sizes, spacing } from "../design/tokens";
import type { Box } from "../page/beside-list";
import { memberColour } from "../people/members";
import { type ScrollingDrag, useDragScroll } from "../shell/drag-scroll";
import { useHousehold } from "../shell/household";
import { useToday } from "../shell/today";
import { foldedBy, onFoldsChanged, toggleFold } from "./folds";
import { ChangeSheet, type Changing } from "./item-sheets";
import { dropAfter, type LaidOutRow, type Landing, partedRows, stepAfter } from "./list-moves";
import { ListRow, type RowMoving } from "./list-row";
import { rowDetails } from "./row-details";
import type { Point } from "./row-gestures";
import { shownTree } from "./task-lists";

/** A list named by its heading, of tasks, bills and the items under them as rows, or `empty`. Items
 *  under an item fold away, as this device remembers. Given `spaces`, rows name their space, and in
 *  a list of one `day` leave its date out. A task's second line and space change it on a sheet. */
export function TaskList({
  heading,
  headingShown = true,
  tasks,
  empty = "No tasks",
  spaces,
  day,
  ticked,
  members,
  onOpenTask,
  onTick,
  onMove,
  carries = false,
  scrollsIn,
  onHolding,
}: {
  heading: string;
  /** Whether the heading is shown, or only names the list for screen readers. */
  headingShown?: boolean;
  tasks: { item: Item; depth: number }[];
  empty?: string;
  spaces?: readonly Space[];
  /** The day the list is of, such as Today's. */
  day?: string;
  /** The tasks that are done, each with the id of the member who ticked it. */
  ticked: ReadonlyMap<string, string>;
  members: readonly Member[];
  onOpenTask: (itemId: string) => void;
  onTick: (itemId: string, done: boolean) => void;
  /** Lets a row held and dragged, or moved by a screen reader, move among the rows beside it: to
   *  just after `after`, one of them, or first when null. */
  onMove?: (itemId: string, after: string | null) => void;
  /** Lets a row held be carried to the spaces' cards, to move its item to another space. */
  carries?: boolean;
  /** The view the list scrolls in, or the list itself: a row carried and let go over it lands
   *  where the rows part, and anywhere else but a space's card goes back to its place. */
  scrollsIn?: RefObject<HostInstance | null>;
  /** Called when a row is picked up, and again when it's let go. */
  onHolding?: (holding: boolean) => void;
}) {
  const { member, state } = useHousehold();
  const folded = useSyncExternalStore(onFoldsChanged, () => foldedBy(member.id));
  const [held, setHeld] = useState<{ id: string; by: number; away: boolean } | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  const [parting, setParting] = useState<Parting>(atRest);
  const [changing, setChanging] = useState<{ itemId: string; what: Changing } | null>(null);
  const pickedUp = useRef<Point>({ x: 0, y: 0 });
  const laidOut = useRef(new Map<string, { y: number; height: number }>());
  const listRef = useRef<HostInstance>(null);
  const carriedOver = useRef<{ area: Box | null; moved: boolean; landing: string }>({
    area: null,
    moved: false,
    landing: "home",
  });
  const carrying = useCarrying();
  const carry = carries ? carrying : null;
  const dragScroll = useDragScroll();
  const scrolling = useRef<{ drag: ScrollingDrag; at: Point } | null>(null);
  const heldDragged = useRef<(at: Point) => void>(() => {});
  useEffect(() => () => scrolling.current?.drag.end(), []);
  const scrolledBy = () => scrolling.current?.drag.scrolled() ?? 0;
  const downBy = (at: Point) => at.y - pickedUp.current.y + scrolledBy();
  const today = useToday();
  const spaceOf = (item: Item) => spaces?.find(({ id }) => id === item.spaceId);
  const amountOf = (item: Item) =>
    isBill(item) ? describeAmount(item.amount, state.budget?.space.currency ?? "") : undefined;
  const tickedIn = (itemId: string) => {
    const by = ticked.get(itemId);
    if (by === undefined) return null;
    return by === "" ? colours.black : memberColour(by, members);
  };
  const fold = (itemId: string) => toggleFold(member.id, itemId, state.items.values());
  const changed = changing ? state.items.get(changing.itemId) : undefined;
  const stopChanging = () => setChanging(null);
  const rows = shownTree(tasks, folded);
  const listed = new Set(tasks.map(({ item }) => item.id));
  const holdingMore = new Set([
    ...[...state.listLines.values()].map(({ parentId }) => parentId),
    ...[...state.items.values()].flatMap(({ id, parentId }) => (listed.has(id) ? [] : [parentId])),
  ]);
  const carriedId = held?.id ?? settling;
  const heldAt = carriedId === null ? -1 : rows.findIndex(({ item }) => item.id === carriedId);
  const heldDepth = rows[heldAt]?.depth ?? 0;
  const underHeld = (index: number) =>
    heldAt >= 0 &&
    index > heldAt &&
    rows.slice(heldAt + 1, index + 1).every(({ depth }) => depth > heldDepth);
  const placed = (): LaidOutRow[] =>
    rows.map(({ item, depth }) => ({
      id: item.id,
      depth,
      ...(laidOut.current.get(item.id) ?? { y: 0, height: 0 }),
    }));
  const letGo = () => {
    setHeld(null);
    onHolding?.(false);
  };
  const moving = (
    item: Item,
    depth: number,
    index: number,
    underIt: number,
    move?: (itemId: string, after: string | null) => void,
  ): RowMoving => {
    const id = item.id;
    const landingAt = (at: Point, away: boolean): Landing => {
      const over = carriedOver.current;
      if (away || (over.moved && !move)) return "nowhere";
      if (!move) return "home";
      if (!over.area || !inside(at, over.area)) return "nowhere";
      const after = dropAfter(placed(), id, downBy(at));
      return after === undefined ? "home" : { after };
    };
    const part = (land: Landing) => {
      const key = typeof land === "string" ? land : `after:${land.after}`;
      if (key === carriedOver.current.landing) return;
      carriedOver.current.landing = key;
      setParting({ shifts: partedRows(placed(), id, land, rowGap).shifts, now: false });
    };
    const stepped = (step: "up" | "down") => {
      if (!move) return undefined;
      const after = stepAfter(
        rows.map((row) => ({ id: row.item.id, depth: row.depth })),
        id,
        step,
      );
      return after === undefined ? undefined : () => move(id, after);
    };
    const isHeld = held?.id === id;
    const under = underHeld(index);
    const dragged = (at: Point) => {
      const away = carry?.move(at) ?? false;
      setHeld({ id, by: downBy(at), away });
      if (scrolling.current) {
        scrolling.current.at = at;
        scrolling.current.drag.follow(at, carry?.top());
      }
      if (!carry) return;
      carriedOver.current.moved = true;
      part(landingAt(at, away));
    };
    if (isHeld) heldDragged.current = dragged;
    return {
      held: isHeld && !carry,
      hidden: carry !== null && (isHeld || settling === id || under),
      by: !carry && held && (isHeld || under) ? held.by : 0,
      gestures: {
        lifted: (at, row) => {
          pickedUp.current = at;
          feel("lift");
          setHeld({ id, by: 0, away: false });
          onHolding?.(true);
          scrolling.current?.drag.end();
          heldDragged.current = dragged;
          const drag = dragScroll?.start(() => {
            const was = scrolling.current;
            if (was) heldDragged.current(was.at);
          });
          scrolling.current = drag ? { drag, at } : null;
          if (carry) {
            carriedOver.current = { area: null, moved: false, landing: "home" };
            setParting(atRest);
            (scrollsIn?.current ?? listRef.current)?.measureInWindow((left, top, width, height) => {
              carriedOver.current.area = { left, top, width, height };
            });
          }
          const indent = depth * sizes.row.indent;
          carry?.lift({
            item,
            look: (
              <ListRow
                item={item}
                depth={0}
                details={rowDetails(item, { today, day })}
                space={spaceOf(item)}
                ticked={tickedIn(id)}
                amount={amountOf(item)}
                under={
                  underIt === 0 ? undefined : { count: underIt, folded: true, onFold: () => {} }
                }
                onTick={() => {}}
                onOpen={() => {}}
              />
            ),
            row: { ...row, left: row.left + indent, width: row.width - indent },
            from: at,
            onSettled: () => setSettling((was) => (was === id ? null : was)),
          });
        },
        dragged,
        dropped: (at) => {
          scrolling.current?.drag.end();
          if (!carry) {
            const after = dropAfter(placed(), id, downBy(at));
            letGo();
            if (after !== undefined) move?.(id, after);
            return;
          }
          setSettling(id);
          const landing = landingAt(at, carry.move(at));
          const land = landing === "nowhere" ? "home" : landing;
          const lands = partedRows(placed(), id, land, rowGap).lands ?? 0;
          const from = pickedUp.current;
          const went = carry.drop(at, { x: from.x, y: from.y + lands - scrolledBy() });
          letGo();
          if (went === "list" && typeof land === "object") {
            move?.(id, land.after);
            setParting(atRestNow);
          } else {
            setParting(went === "space" ? atRestNow : atRest);
          }
        },
        cancelled: () => {
          scrolling.current?.drag.end();
          if (carry) {
            setSettling(id);
            setParting(atRest);
          }
          carry?.cancel();
          letGo();
        },
      },
      onMoveUp: stepped("up"),
      onMoveDown: stepped("down"),
    };
  };
  return (
    <View ref={listRef} style={styles.list} accessibilityRole="list" accessibilityLabel={heading}>
      {headingShown ? (
        <Text style={styles.heading} accessibilityRole="header">
          {heading}
        </Text>
      ) : null}
      {tasks.length === 0 ? <Text style={styles.line}>{empty}</Text> : null}
      {rows.map(({ item, depth, under }, index) => (
        <LandsHere
          key={item.id}
          itemId={item.id}
          wash={memberColour(item.createdBy, members)}
          gap={rowGap}
          above={held?.id === item.id}
          onLayout={({ nativeEvent: { layout } }) => laidOut.current.set(item.id, layout)}
        >
          <Shifted by={parting.shifts.get(item.id) ?? 0} now={parting.now}>
            <ListRow
              item={item}
              depth={depth}
              details={rowDetails(item, { today, day })}
              space={spaceOf(item)}
              ticked={tickedIn(item.id)}
              amount={amountOf(item)}
              more={holdingMore.has(item.id)}
              under={
                under === 0
                  ? undefined
                  : { count: under, folded: folded.has(item.id), onFold: () => fold(item.id) }
              }
              moving={
                (onMove || carry) && !isBill(item)
                  ? moving(item, depth, index, under, onMove)
                  : undefined
              }
              onTick={(done) => onTick(item.id, done)}
              onOpen={isBill(item) ? undefined : () => onOpenTask(item.id)}
              onChange={
                item.kind === ItemKind.NOTE || isBill(item)
                  ? undefined
                  : (what) => setChanging({ itemId: item.id, what })
              }
            />
          </Shifted>
        </LandsHere>
      ))}
      {changing && changed ? (
        <ChangeSheet
          item={changed}
          changing={changing.what}
          onClose={stopChanging}
          onDeleted={stopChanging}
        />
      ) : null}
    </View>
  );
}

type Parting = { shifts: ReadonlyMap<string, number>; now: boolean };

const atRest: Parting = { shifts: new Map(), now: false };
const atRestNow: Parting = { shifts: new Map(), now: true };

function Shifted({ by, now, children }: { by: number; now: boolean; children: ReactNode }) {
  const reduce = useReduceMotion();
  const [shift] = useState(() => new Animated.Value(by));
  const last = useRef(by);
  useLayoutEffect(() => {
    const was = last.current;
    last.current = by;
    if (now || reduce) {
      shift.stopAnimation();
      shift.setValue(by);
      return;
    }
    if (by === was) return;
    const moving = moveAt(shift, by, paces.settle, false);
    moving.start();
    return () => moving.stop();
  }, [shift, by, now, reduce]);
  return <Animated.View style={{ transform: [{ translateY: shift }] }}>{children}</Animated.View>;
}

const rowGap = spacing.extraSmall;

const styles = StyleSheet.create({
  list: { gap: rowGap, marginBottom: spacing.medium },
  heading: text.heading,
  line: text.detail,
});
