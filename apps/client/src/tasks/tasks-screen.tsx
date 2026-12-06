import { limitItemTitle } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { router } from "expo-router";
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
import { placeHref, placeOfSpace } from "../shell/places";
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

/** A space's page, the Inbox's too, opening on its newest page or on page `page`, with its tasks
 *  as stickers, and ways to move between its pages, add tasks, open a task or an event above the
 *  page, show the spaces or the task lists, and show the space's notebook with `onShowNotebook`.
 *  An archived space's page can only be looked at, and restored. */
export function TasksScreen({
  spaceId,
  page,
  onShowNotebook,
}: {
  spaceId: string;
  page?: number;
  onShowNotebook: () => void;
}) {
  const { member, state, sync } = useHousehold();
  const [chosen, setChosen] = useState<number | null>(page ?? null);
  const [panel, setPanel] = useState<"spaces" | "lists" | "list" | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [asked, setAsked] = useState(page);
  if (page !== asked) {
    setAsked(page);
    if (page !== undefined) setChosen(page);
  }
  const shownSpace =
    state.spaces.find(({ id }) => id === spaceId) ??
    state.archivedSpaces.find(({ id }) => id === spaceId);
  const newest = newestSpacePage(spaceId, state.pages);
  const space = { spaceId, number: chosen === null ? newest : Math.min(chosen, newest) };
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
  const bodyPageOf = openTask?.id ?? openEvent?.parentId;
  const shown: OpenPage = bodyPageOf
    ? { kind: "item", itemId: bodyPageOf }
    : { kind: "space", ...space };
  const saysWhoSees = !bodyPageOf && (!wide || shownSpace.kind === SpaceKind.INBOX);
  const subtitle = archived
    ? "Archived · restore it to change it"
    : saysWhoSees
      ? describeWhoSees(shownSpace)
      : undefined;

  return (
    <View style={styles.fill}>
      <TitleRow
        title={describePage(shown, {
          spaces: [...state.spaces, ...state.archivedSpaces],
          items: state.items,
        })}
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
          onShowOnPage={(taskSpaceId, number) => {
            setOpenTaskId(null);
            if (taskSpaceId === spaceId) setChosen(number);
            else showSpacePage(taskSpaceId, number, state.spaces);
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
      ) : archived ? null : (
        <SpacePageBar
          page={space}
          newest={newest}
          sync={sync}
          showingList={panel === "list"}
          onToggleList={() => toggle("list")}
          onOpen={({ number }) => setChosen(number)}
        />
      )}
      <View style={styles.fill}>
        <PageView page={shown} onOpenItem={open} />
        {openItem || archived ? null : panel === "spaces" ? (
          <SpacesPanel
            state={state}
            sync={sync}
            memberId={member.id}
            onOpen={(id) => {
              setPanel(null);
              if (id === spaceId) setChosen(null);
              else showSpacePage(id, undefined, state.spaces);
            }}
          />
        ) : panel === "lists" || panel === "list" ? (
          <TasksPanel
            state={state}
            only={panel === "list" ? { spaceId } : undefined}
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

/** Opens the space `spaceId`'s view, on its page `number`, or where it was left. */
function showSpacePage(spaceId: string, number: number | undefined, spaces: readonly Space[]) {
  const href = placeHref(placeOfSpace(spaceId, spaces));
  router.navigate(number === undefined ? href : { pathname: href, params: { page: number } });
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
