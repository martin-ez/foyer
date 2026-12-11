import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StyleSheet, Text, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/event-editor";
import { Button } from "../design/buttons";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { titleOf } from "../notebook/notes";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import type { SyncState } from "../sync/household-sync";
import { TaskEditor } from "./task-editor";
import { canMoveTo, doneTasks } from "./task-lists";

/** What someone changes in place, from an item's head or its row: its details, or its space. */
export type Changing = "details" | "space";

/** A sheet that changes a task's or an event's details until it's closed, or it's deleted from
 *  there, then `onDeleted`; or that asks which space to move it to, and closes once it's moved.
 *  Nothing for a note. */
export function ChangeSheet({
  item,
  changing,
  onClose,
  onDeleted,
}: {
  item: Item;
  changing: Changing;
  onClose: () => void;
  onDeleted: () => void;
}) {
  if (item.kind === ItemKind.NOTE) return null;
  if (changing === "space") return <MoveSheet item={item} onClose={onClose} />;
  return <DetailsSheet item={item} onClose={onClose} onDeleted={onDeleted} />;
}

function DetailsSheet({
  item,
  onClose,
  onDeleted,
}: {
  item: Item;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { state, sync } = useHousehold();
  const open = useOpenItem();
  const kind = item.kind === ItemKind.EVENT ? "Event" : "Task";
  return (
    <Sheet label={`${kind}: ${item.title}`} onClose={onClose}>
      <SheetHeading title={kind} label onClose={onClose} />
      <SheetBody>
        {item.kind === ItemKind.EVENT ? (
          <EventEditor
            event={item}
            spaces={spacesWithCalendar(state.spaces)}
            onSheet
            onOpenTask={open}
            onClose={onDeleted}
          />
        ) : (
          <TaskEditor
            task={item}
            done={doneTasks(state.items, state.completions.values()).has(item.id)}
            state={state}
            sync={sync}
            onOpenTask={open}
            onDeleted={onDeleted}
          />
        )}
      </SheetBody>
    </Sheet>
  );
}

function MoveSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { state } = useHousehold();
  const title = `Move “${titleOf(item)}”`;
  return (
    <Sheet label={title} onClose={onClose}>
      <SheetHeading title={title} onClose={onClose} />
      <SheetBody>
        <MoveTo item={item} state={state} onMoved={onClose} />
      </SheetBody>
    </Sheet>
  );
}

function MoveTo({ item, state, onMoved }: { item: Item; state: SyncState; onMoved: () => void }) {
  const { sync } = useHousehold();
  const event = item.kind === ItemKind.EVENT;
  const others = event
    ? spacesWithCalendar(state.spaces).filter(({ id }) => id !== item.spaceId)
    : state.spaces.filter(
        ({ id }) => id !== item.spaceId && canMoveTo(item, id, state.items, state.spaces),
      );
  if (event && item.seriesId !== "") {
    return (
      <Text style={text.detail}>A repeating event moves with its series, in Google Calendar.</Text>
    );
  }
  if (others.length === 0) {
    return (
      <Text style={text.detail}>
        {event
          ? "No other space has a Google calendar for it."
          : "No other space can take it with the items under it."}
      </Text>
    );
  }
  return (
    <View style={styles.choices}>
      {others.map((space) => (
        <Button
          key={space.id}
          title={nameOf(space)}
          accessibilityLabel={`Move to ${nameOf(space)}`}
          onPress={() => {
            if (event) sync.moveEvent(item.id, space.id);
            else sync.moveTask(item.id, space.id);
            onMoved();
          }}
        />
      ))}
    </View>
  );
}

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
});
