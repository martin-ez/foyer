import { limitItemTitle } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ComponentRef, useRef, useState } from "react";
import { StyleSheet, Text, type TextInput, View } from "react-native";
import { Button, DroppablePill, RoundButton } from "../design/buttons";
import { Field } from "../design/field";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import type { CaptureStart } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { Sheet, SheetBody } from "../shell/sheets";
import { SpaceTab } from "../spaces/space-tab";
import { addedTo, captureDay, startOfCapture } from "./capture-start";

/** The capture, on a sheet: a line that adds a task with each title entered, says where it went
 *  until the next is typed, and clears for it. It starts from `start`, its space and day each in a
 *  pill that drops it, or else in the member's Inbox with no date. Nothing asks for a kind. */
export function CaptureSheet({ start, onClose }: { start: CaptureStart; onClose: () => void }) {
  const { state, sync } = useHousehold();
  const [title, setTitle] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const [dropped, setDropped] = useState({ from: start, space: false, date: false });
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const today = localToday();
  const inbox = state.spaces.find(({ kind }) => kind === SpaceKind.INBOX);
  const startsFrom = dropped.from === start ? dropped : { space: false, date: false };
  const { space, date } = startOfCapture(start, state.spaces, startsFrom);
  const into = space ?? inbox;
  const blocked = !into || sync.titleProblem(title) !== null;
  const add = () => {
    if (!into || blocked) return;
    sync.addTask(into.id, title, date ? { date } : undefined);
    setTitle("");
    setAdded(addedTo(title, { space, date }, today));
  };
  const drop = (part: "space" | "date") => {
    setDropped({ ...startsFrom, from: start, [part]: true });
    setAdded(null);
    field.current?.focus();
  };
  const said = !into ? "Waiting for the household's spaces…" : (added ?? "");

  return (
    <Sheet label="Capture" width="capture" onClose={onClose}>
      <SheetBody alone>
        <View style={styles.line}>
          <Field
            ref={field}
            label="Title"
            labelHidden
            style={styles.title}
            value={title}
            onChangeText={(text) => {
              setTitle(limitItemTitle(text));
              setAdded(null);
            }}
            onSubmitEditing={add}
            submitBehavior="submit"
            blurOnSubmit={false}
            autoFocus
            placeholder="Capture a task"
          />
          <Button title="Add" look="ink" disabled={blocked} onPress={add} />
          <RoundButton label="Close" picture="close" onPress={onClose} />
        </View>
        <View>
          {!space && !date ? (
            said === "" ? (
              <Text style={text.detail}>
                Goes to your Inbox · Return adds it and clears the line
              </Text>
            ) : null
          ) : (
            <>
              <View style={styles.where}>
                <Text style={text.detail}>{space ? "Goes to" : "Goes to your Inbox, dated"}</Text>
                {space ? (
                  <DroppablePill
                    title={space.name}
                    label={`Don't put it in ${space.name}`}
                    before={<SpaceTab colour={space.colour} />}
                    onDrop={() => drop("space")}
                  />
                ) : null}
                {space && date ? <Text style={text.detail}>dated</Text> : null}
                {date ? (
                  <DroppablePill
                    title={captureDay(date, today)}
                    label={`Don't date it ${captureDay(date, today)}`}
                    onDrop={() => drop("date")}
                  />
                ) : null}
              </View>
              {said === "" ? (
                <Text style={text.detail}>Return adds it and clears the line</Text>
              ) : null}
            </>
          )}
          <Text style={text.detail} role="status" accessibilityLiveRegion="polite">
            {said}
          </Text>
        </View>
      </SheetBody>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: spacing.medium },
  title: { flex: 1, minWidth: 0 },
  where: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
});
