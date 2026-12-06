import { limitItemTitle } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { Button } from "../design/buttons";
import { field, text, useLayout } from "../design/styles";
import { openNote } from "../notebook/open-note";
import { describePage, type OpenPage } from "../page/open-page";
import { PageView } from "../page/page-view";
import { newestSpacePage } from "../page/sticker-layout";
import { Bar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import { TitleRow } from "../shell/title-row";
import { SpaceTools } from "../spaces/space-tools";
import { describeWhoSees } from "../spaces/who-sees";
import type { HouseholdSync } from "../sync/household-sync";
import { SpacesPanel } from "../sync/spaces-panel";
import { TaskEditor } from "./task-editor";
import { doneTasks } from "./task-lists";
import { TasksPanel } from "./tasks-panel";
import { useTick } from "./ticking";

type SpacePage = { spaceId: string; number: number };

/** The member's spaces and their tasks: a space's page, opening on the Inbox's newest, with ways to
 *  move between pages, add tasks, open a task or an event above its page, and show the spaces, the
 *  task lists or Today's alone, which it opens showing when `openOnToday` is on. */
export function TasksScreen({ openOnToday = false }: { openOnToday?: boolean }) {
  const { member, state, sync } = useHousehold();
  const [chosen, setChosen] = useState<SpacePage | null>(null);
  const [panel, setPanel] = useState<"spaces" | "lists" | "list" | "today" | null>(
    openOnToday ? "today" : null,
  );
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const inbox = state.spaces.find(({ kind }) => kind === SpaceKind.INBOX);
  const shownSpace = state.spaces.some(({ id }) => id === chosen?.spaceId) ? chosen : null;
  const space =
    shownSpace ??
    (inbox ? { spaceId: inbox.id, number: newestSpacePage(inbox.id, state.pages) } : null);
  const openItem = openTaskId === null ? undefined : state.items.get(openTaskId);
  const openTask = openItem?.kind === ItemKind.TASK ? openItem : undefined;
  const openEvent = openItem?.kind === ItemKind.EVENT ? openItem : undefined;
  const open = (itemId: string) => {
    if (state.items.get(itemId)?.kind === ItemKind.NOTE) openNote(itemId);
    else setOpenTaskId(itemId);
  };
  const toggle = (which: typeof panel) => {
    setOpenTaskId(null);
    setPanel(panel === which ? null : which);
  };
  const tick = useTick();
  const { wide } = useLayout();

  if (!space) {
    return (
      <View style={styles.fill}>
        <TitleRow title="Tasks" />
        <View style={styles.empty}>
          <Text style={styles.line}>Waiting for the household's spaces…</Text>
        </View>
      </View>
    );
  }
  const bodyPageOf = openTask?.id ?? openEvent?.parentId;
  const shown: OpenPage = bodyPageOf
    ? { kind: "item", itemId: bodyPageOf }
    : { kind: "space", ...space };
  const shownSpaceOf = bodyPageOf ? undefined : state.spaces.find(({ id }) => id === space.spaceId);
  const saysWhoSees = shownSpaceOf && (!wide || shownSpaceOf.kind === SpaceKind.INBOX);

  return (
    <View style={styles.fill}>
      <TitleRow
        title={describePage(shown, state)}
        subtitle={saysWhoSees ? describeWhoSees(shownSpaceOf) : undefined}
      >
        <Button
          title={panel === "spaces" ? "Hide spaces" : "Spaces"}
          onPress={() => toggle("spaces")}
        />
        <Button
          title={panel === "lists" ? "Hide all lists" : "All lists"}
          onPress={() => toggle("lists")}
        />
        <Button
          title={panel === "today" ? "Hide Today list" : "Today list"}
          onPress={() => toggle("today")}
        />
        {shownSpaceOf ? (
          <SpaceTools space={shownSpaceOf} members={state.members} sync={sync} />
        ) : null}
      </TitleRow>
      {openTask ? (
        <TaskEditor
          key={openTask.id}
          task={openTask}
          done={doneTasks(state.items, state.completions.values()).has(openTask.id)}
          state={state}
          sync={sync}
          onShowOnPage={(spaceId, number) => {
            setChosen({ spaceId, number });
            setOpenTaskId(null);
          }}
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
      ) : (
        <SpacePageBar
          page={space}
          newest={newestSpacePage(space.spaceId, state.pages)}
          sync={sync}
          showingList={panel === "list"}
          onToggleList={() => toggle("list")}
          onOpen={setChosen}
        />
      )}
      <View style={styles.fill}>
        <PageView page={shown} onOpenItem={open} />
        {openItem ? null : panel === "spaces" ? (
          <SpacesPanel
            state={state}
            sync={sync}
            memberId={member.id}
            onOpen={(spaceId) => {
              setChosen({ spaceId, number: newestSpacePage(spaceId, state.pages) });
              setPanel(null);
            }}
          />
        ) : panel === "lists" || panel === "list" || panel === "today" ? (
          <TasksPanel
            state={state}
            only={
              panel === "list"
                ? { spaceId: space.spaceId }
                : panel === "today"
                  ? "today"
                  : undefined
            }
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

function SpacePageBar({
  page,
  newest,
  sync,
  showingList,
  onToggleList,
  onOpen,
}: {
  page: SpacePage;
  newest: number;
  sync: HouseholdSync;
  showingList: boolean;
  onToggleList: () => void;
  onOpen: (page: SpacePage) => void;
}) {
  const [title, setTitle] = useState("");
  const blocked = sync.titleProblem(title) !== null;
  const open = (number: number) => onOpen({ spaceId: page.spaceId, number });
  const add = () => {
    if (blocked) return;
    const { pageNumber } = sync.addTask(page.spaceId, title);
    setTitle("");
    open(pageNumber);
  };

  return (
    <Bar>
      <Button
        title="Previous page"
        disabled={page.number <= 1}
        onPress={() => open(page.number - 1)}
      />
      <Button
        title="Next page"
        disabled={page.number >= newest}
        onPress={() => open(page.number + 1)}
      />
      <Button title={showingList ? "Hide list" : "List"} onPress={onToggleList} />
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
  grow: { flex: 1, minWidth: 120 },
  input: field,
});
