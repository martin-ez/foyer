import { limitItemTitle } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useDayCounts } from "../capture/month-picker";
import { TaskWhenPanel } from "../capture/when-panel";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { text, textState } from "../design/styles";
import { spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import { useToday } from "../shell/today";
import { archivedSpaceOf, type HouseholdSync, type SyncState } from "../sync/household-sync";
import { ArchivedItem } from "./archived-item";
import { Checkbox } from "./checkbox";
import { useTitleWriter } from "./list-live";
import { repeatProblem } from "./repeats";
import { changedFields, pickWhen, shownFields, shownRepeat, type TaskEdits } from "./task-edits";
import { DeleteTask, TaskNesting } from "./task-nesting";
import { useTick } from "./ticking";
import { TurnTask } from "./turn-task";

/** A task's title, when it is and how it repeats, to edit and save without undoing changes made
 *  elsewhere, the title left to whoever else writes it in the list the device is in, with ways to
 *  tick it, untick done occurrences, nest, turn it and delete it after asking, then `onDeleted`. */
export function TaskEditor({
  task,
  done,
  state,
  sync,
  onOpenTask,
  onDeleted,
}: {
  task: Item;
  done: boolean;
  state: SyncState;
  sync: HouseholdSync;
  onOpenTask: (itemId: string) => void;
  onDeleted: () => void;
}) {
  const tick = useTick();
  const [edits, setEdits] = useState<TaskEdits>({});
  const today = useToday();
  const counts = useDayCounts();
  const writer = useTitleWriter(sync, task);
  if (writer && edits.title !== undefined) {
    const { title: _, ...kept } = edits;
    setEdits(kept);
  }
  const archived = archivedSpaceOf(state, task);
  if (archived) return <ArchivedItem item={task} space={archived} done={done} />;
  const shown = shownFields(task, edits);
  const { date, time } = shown;
  const title = writer ? (writer.typed ?? task.title) : shown.title;
  const repeat = shownRepeat(task, edits);
  const changes = changedFields(task, edits);
  const problems = {
    title: writer ? null : sync.titleProblem(title),
    repeat: repeatProblem(repeat, date, today),
  };
  const problem = problems.title ?? problems.repeat;
  const save = () => {
    if (problem) return;
    const { rule, from } = changes.repeat ?? {};
    if (changes.title !== undefined) sync.setTitle(task.id, changes.title);
    if (changes.repeat && !rule) sync.setRepeat(task.id, null, "schedule");
    if (changes.date !== undefined) sync.setDate(task.id, changes.date);
    if (changes.time !== undefined) sync.setTime(task.id, changes.time);
    if (rule && from) sync.setRepeat(task.id, rule, from);
    setEdits({});
  };
  const doneBefore = [...state.completions.values()]
    .filter(({ itemId, occurrence }) => itemId === task.id && occurrence !== "")
    .sort((a, b) => (a.occurrence < b.occurrence ? 1 : a.occurrence > b.occurrence ? -1 : 0))
    .slice(0, 5);
  const nameOf = (memberId: string) =>
    state.members.find(({ id }) => id === memberId)?.name ?? "someone";

  return (
    <View style={styles.form} accessibilityLabel={`Task: ${task.title}`}>
      <Checkbox checked={done} label="Done" onChange={(ticked) => tick(task.id, ticked)}>
        <Text style={styles.line}>{task.repeat ? `Done for ${task.date}` : "Done"}</Text>
      </Checkbox>
      <Field
        label="Title"
        value={title}
        onChangeText={(text) => setEdits((before) => ({ ...before, title: limitItemTitle(text) }))}
        problem={problems.title}
        writer={writer && { memberId: writer.memberId, members: state.members }}
      />
      <TaskWhenPanel
        when={{ date, time, repeat }}
        today={today}
        counts={counts}
        onChange={(picked) => setEdits((before) => pickWhen(task, before, picked, today))}
      />
      {problems.repeat ? <Text style={styles.problem}>{problems.repeat}</Text> : null}
      <View style={styles.row}>
        <Button
          title="Save"
          look="ink"
          disabled={Object.keys(changes).length === 0 || problem !== null}
          onPress={save}
        />
      </View>
      {doneBefore.length > 0 ? (
        <View style={styles.history} accessibilityRole="list" accessibilityLabel="Done before">
          <Text style={styles.line}>Done before</Text>
          {doneBefore.map(({ id, occurrence, doneBy }) => (
            <View key={id} style={styles.row}>
              <Chip memberId={doneBy} members={state.members} />
              <Text style={styles.line}>
                {occurrence}, ticked by {nameOf(doneBy)}
              </Text>
              <Button
                title="Untick"
                accessibilityLabel={`Untick ${occurrence}`}
                onPress={() => sync.untickTask(task.id, occurrence)}
              />
            </View>
          ))}
        </View>
      ) : null}
      <TaskNesting task={task} state={state} sync={sync} onOpenTask={onOpenTask} />
      <TurnTask task={task} state={state} sync={sync} />
      <DeleteTask task={task} state={state} sync={sync} onDeleted={onDeleted} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.small },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  line: text.detail,
  history: { gap: spacing.extraSmall },
  problem: { ...text.detail, ...textState.alert },
});
