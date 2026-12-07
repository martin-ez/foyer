import { limitItemTitle } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { Button } from "../design/buttons";
import { field, text, useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { describePage } from "../page/open-page";
import { PageView } from "../page/page-view";
import { Bar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import { placeHref, placeOfSpace } from "../shell/places";
import { TitleRow } from "../shell/title-row";
import { SpaceTools } from "../spaces/space-tools";
import { describeWhoSees } from "../spaces/who-sees";
import type { HouseholdSync } from "../sync/household-sync";
import { SpacesPanel } from "../sync/spaces-panel";
import { TaskEditor } from "./task-editor";
import { doneTasks, spaceTree, whoTicked } from "./task-lists";
import { TaskList, TasksPanel } from "./tasks-panel";
import { useTick } from "./ticking";

/** A space's view, the Inbox's too: its tasks as a list, in the order people put them in, with
 *  ways to add, open, tick and move tasks, and show the spaces, all the lists or, with
 *  `onShowNotebook`, its notebook. An open task or event shows its editor over its body page. An
 *  archived space's list is only looked at, and restored. */
export function TasksScreen({
  spaceId,
  onShowNotebook,
}: {
  spaceId: string;
  onShowNotebook: () => void;
}) {
  const { member, state, sync } = useHousehold();
  const [panel, setPanel] = useState<"spaces" | "lists" | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [holding, setHolding] = useState(false);
  const shownSpace =
    state.spaces.find(({ id }) => id === spaceId) ??
    state.archivedSpaces.find(({ id }) => id === spaceId);
  const openItem = openTaskId === null ? undefined : state.items.get(openTaskId);
  const openTask = openItem?.kind === ItemKind.TASK ? openItem : undefined;
  const openEvent = openItem?.kind === ItemKind.EVENT ? openItem : undefined;
  const open = (itemId: string) => {
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else setOpenTaskId(itemId);
  };
  const toggle = (which: typeof panel) => {
    setOpenTaskId(null);
    setPanel(panel === which ? null : which);
  };
  const tick = useTick();
  const { wide } = useLayout();

  if (!shownSpace) {
    return (
      <View style={styles.fill}>
        <TitleRow title="Space" />
        <View style={styles.empty}>
          <Text style={styles.line}>
            This space isn't here. It may no longer be shared with you.
          </Text>
        </View>
      </View>
    );
  }
  const archived = shownSpace.archived;
  const name = shownSpace.kind === SpaceKind.INBOX ? "Inbox" : shownSpace.name;
  const bodyPageOf = openTask?.id ?? openEvent?.parentId;
  const saysWhoSees = !bodyPageOf && (!wide || shownSpace.kind === SpaceKind.INBOX);
  const subtitle = archived
    ? "Archived · restore it to change it"
    : saysWhoSees
      ? describeWhoSees(shownSpace)
      : undefined;
  const ticked = whoTicked(state.items, state.completions.values());

  return (
    <View style={styles.fill}>
      <TitleRow
        title={bodyPageOf ? describePage({ kind: "item", itemId: bodyPageOf }, state) : name}
        subtitle={subtitle}
      >
        {archived ? (
          <Button title="Restore" look="ink" onPress={() => sync.restoreSpace(spaceId)} />
        ) : (
          <>
            <Button title="Notebook" onPress={onShowNotebook} />
            <Button
              title={panel === "spaces" ? "Hide spaces" : "Spaces"}
              onPress={() => toggle("spaces")}
            />
            <Button
              title={panel === "lists" ? "Hide all lists" : "All lists"}
              onPress={() => toggle("lists")}
            />
            {bodyPageOf ? null : (
              <SpaceTools space={shownSpace} members={state.members} sync={sync} />
            )}
          </>
        )}
      </TitleRow>
      {openTask ? (
        <TaskEditor
          key={openTask.id}
          task={openTask}
          done={doneTasks(state.items, state.completions.values()).has(openTask.id)}
          state={state}
          sync={sync}
          onOpenTask={open}
          onClose={() => setOpenTaskId(null)}
        />
      ) : openEvent ? (
        <EventEditor
          key={openEvent.id}
          event={openEvent}
          spaces={spacesWithCalendar(state.spaces)}
          onOpenTask={open}
          onClose={() => setOpenTaskId(null)}
        />
      ) : archived ? null : (
        <AddTask spaceId={spaceId} sync={sync} />
      )}
      <View style={styles.fill}>
        {bodyPageOf ? (
          <PageView page={{ kind: "item", itemId: bodyPageOf }} onOpenItem={open} />
        ) : (
          <ScrollView contentContainerStyle={styles.list} scrollEnabled={!holding}>
            <TaskList
              heading={name}
              headingShown={false}
              tasks={spaceTree(spaceId, state.items.values())}
              ticked={ticked}
              members={state.members}
              onOpenTask={open}
              onTick={tick}
              onMove={archived ? undefined : (itemId, after) => sync.moveInList(itemId, after)}
              onHolding={setHolding}
            />
          </ScrollView>
        )}
        {openItem || archived ? null : panel === "spaces" ? (
          <SpacesPanel
            state={state}
            sync={sync}
            memberId={member.id}
            onOpen={(id) => {
              setPanel(null);
              if (id !== spaceId) showSpace(id, state.spaces);
            }}
          />
        ) : panel === "lists" ? (
          <TasksPanel
            state={state}
            showDone={showDone}
            onShowDone={setShowDone}
            onOpenTask={open}
            onTick={tick}
          />
        ) : null}
      </View>
    </View>
  );
}

function showSpace(spaceId: string, spaces: readonly Space[]) {
  router.navigate(placeHref(placeOfSpace(spaceId, spaces)));
}

function AddTask({ spaceId, sync }: { spaceId: string; sync: HouseholdSync }) {
  const [title, setTitle] = useState("");
  const blocked = sync.titleProblem(title) !== null;
  const add = () => {
    if (blocked) return;
    sync.addTask(spaceId, title);
    setTitle("");
  };

  return (
    <Bar>
      <TextInput
        style={[styles.input, styles.grow]}
        value={title}
        onChangeText={(text) => setTitle(limitItemTitle(text))}
        onSubmitEditing={add}
        placeholder="New task"
        accessibilityLabel="New task"
      />
      <Button title="Add task" look="ink" disabled={blocked} onPress={add} />
    </Bar>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
  list: { padding: spacing.medium, maxWidth: sizes.column },
  grow: { flex: 1, minWidth: 120 },
  input: field,
});
