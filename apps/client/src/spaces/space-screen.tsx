import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { router, useLocalSearchParams } from "expo-router";
import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { Button } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { NotebookLine } from "../notebook/notebook-line";
import { NotebookOnItsOwn, NotebookTitle } from "../notebook/notebook-screen";
import { openNote } from "../notebook/open-note";
import { useNotebook } from "../notebook/use-notebook";
import { describePage } from "../page/open-page";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import { CaptureAtFoot } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { KeptWhileHidden } from "../shell/in-front";
import { placeHref, placeOfSpace } from "../shell/places";
import { TitleRow } from "../shell/title-row";
import { SpacesPanel } from "../sync/spaces-panel";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks, spaceTree, whoTicked } from "../tasks/task-lists";
import { TaskList, TasksPanel } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";
import { spaceCoverColour } from "./space-colours";
import { SpaceListTools, type SpacePanel } from "./space-list-tools";
import { SpaceChips, SpaceMenu } from "./space-tools";
import { describeWhoSees } from "./who-sees";

/** The views of the spaces opened at their own addresses, each kept with its state while another
 *  is shown, showing the space `spaceId`'s. */
export function SpacesKeptOpen({ spaceId }: { spaceId: string }) {
  const [opened, setOpened] = useState<readonly string[]>([spaceId]);
  if (!opened.includes(spaceId)) setOpened([...opened, spaceId]);
  const asked = useAskedFor();
  return (
    <>
      {(opened.includes(spaceId) ? opened : [...opened, spaceId]).map((id) => (
        <KeptWhileHidden key={id} shown={id === spaceId}>
          <SpaceScreen spaceId={id} {...(id === spaceId ? asked : {})} />
        </KeptWhileHidden>
      ))}
    </>
  );
}

/** The Inbox's view, once the household has said which space it is. */
export function InboxKeptOpen({ inboxId }: { inboxId: string | undefined }) {
  const asked = useAskedFor();
  if (!inboxId) {
    return (
      <View style={styles.fill}>
        <TitleRow title="Inbox" />
        <View style={styles.empty}>
          <Text style={styles.line}>Waiting for the household's spaces…</Text>
        </View>
      </View>
    );
  }
  return <SpaceScreen spaceId={inboxId} {...asked} />;
}

/** A space's view, the Inbox's too: its title, with the chips of whoever sees it and its menu, its
 *  tasks as a list in people's order, to tick, move and open, and its notebook, open beside the
 *  list on a wide screen, or on a phone on its own from a line above the list, on `note` when
 *  asked. A task opened shows its editor in the list's place, and its body page. An archived
 *  space's view is only looked at, and restored. */
function SpaceScreen({ spaceId, note }: { spaceId: string; note?: string }) {
  const { member, state, sync } = useHousehold();
  const layout = useLayout();
  const { wide, margin } = layout;
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [panel, setPanel] = useState<SpacePanel | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [holding, setHolding] = useState(false);
  const [spread, setSpread] = useState(false);
  const [notebookShown, setNotebookShown] = useState(note !== undefined);
  const [notebookOpened, setNotebookOpened] = useState(notebookShown);
  const [askedNote, setAskedNote] = useState(note);
  if (note !== askedNote) {
    setAskedNote(note);
    if (note) {
      setNotebookShown(true);
      setOpenItemId(null);
    }
  }
  if (notebookShown && !notebookOpened) setNotebookOpened(true);
  const tick = useTick();
  const open = (itemId: string) => {
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) {
      openNote(item, state.spaces);
      return;
    }
    setPanel(null);
    setOpenItemId(itemId);
  };
  const notebook = useNotebook(spaceId, {
    openNoteId: note,
    onOpened: () => router.setParams({ note: undefined }),
    onOpenItem: wide && !spread ? open : undefined,
  });

  const shownSpace =
    state.spaces.find(({ id }) => id === spaceId) ??
    state.archivedSpaces.find(({ id }) => id === spaceId);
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
  const openItem = openItemId === null ? undefined : state.items.get(openItemId);
  const openTask = openItem?.kind === ItemKind.TASK ? openItem : undefined;
  const openEvent = openItem?.kind === ItemKind.EVENT ? openItem : undefined;
  const bodyPageOf = openTask?.id ?? openEvent?.parentId;
  const spreadNow = wide && spread && notebook.onPage && !bodyPageOf;
  const saysWhoSees = !bodyPageOf && (!wide || shownSpace.kind === SpaceKind.INBOX);
  const subtitle = archived
    ? "Archived · restore it to change it"
    : saysWhoSees
      ? describeWhoSees(shownSpace)
      : undefined;
  const closeItem = () => setOpenItemId(null);
  const showNotebook = () => {
    notebook.reopen();
    setNotebookShown(true);
  };

  const title = (
    <TitleRow
      title={bodyPageOf ? describePage({ kind: "item", itemId: bodyPageOf }, state) : name}
      subtitle={subtitle}
      beside={
        bodyPageOf || archived ? undefined : (
          <SpaceChips space={shownSpace} members={state.members} />
        )
      }
    >
      {archived ? (
        <Button title="Restore" look="ink" onPress={() => sync.restoreSpace(spaceId)} />
      ) : bodyPageOf ? null : (
        <SpaceMenu space={shownSpace} sync={sync} />
      )}
    </TitleRow>
  );
  const editor = openTask ? (
    <TaskEditor
      key={openTask.id}
      task={openTask}
      done={doneTasks(state.items, state.completions.values()).has(openTask.id)}
      state={state}
      sync={sync}
      onOpenTask={open}
      onClose={closeItem}
    />
  ) : openEvent ? (
    <EventEditor
      key={openEvent.id}
      event={openEvent}
      spaces={spacesWithCalendar(state.spaces)}
      onOpenTask={open}
      onClose={closeItem}
    />
  ) : null;
  const bodyPage = bodyPageOf ? (
    <PageView page={{ kind: "item", itemId: bodyPageOf }} onOpenItem={open} />
  ) : null;
  const list = (above?: ReactNode) => (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={[
          styles.list,
          { paddingHorizontal: margin },
          wide ? { paddingBottom: margin * 2 + sizes.capture.wide } : null,
        ]}
        scrollEnabled={!holding}
      >
        {above}
        <TaskList
          heading={name}
          headingShown={false}
          tasks={spaceTree(spaceId, state.items.values())}
          ticked={whoTicked(state.items, state.completions.values())}
          members={state.members}
          onOpenTask={open}
          onTick={tick}
          onMove={archived ? undefined : (itemId, after) => sync.moveInList(itemId, after)}
          onHolding={setHolding}
        />
      </ScrollView>
      {archived ? null : panel === "spaces" ? (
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
  );
  const listTools = archived ? null : (
    <SpaceListTools spaceId={spaceId} sync={sync} panel={panel} onPanel={setPanel} />
  );

  if (wide) {
    return (
      <PageBesideList
        kind="notebook"
        title={
          spreadNow ? (
            <>
              <NotebookTitle notebook={notebook} onBringListBack={() => setSpread(false)} />
              {notebook.tools}
            </>
          ) : (
            title
          )
        }
        list={
          <>
            {editor ?? listTools}
            {editor ? null : list()}
            {spreadNow ? null : <CaptureAtFoot inset={margin} />}
          </>
        }
        page={bodyPageOf ? undefined : notebook.size}
        where={notebook.where}
        turning={notebook.turning}
        spread={spreadNow}
        onSpread={setSpread}
        onTurn={notebook.onTurn}
        next={notebook.next}
        cover={notebook.cover}
      >
        {bodyPage ?? notebook.page}
      </PageBesideList>
    );
  }

  return (
    <>
      <KeptWhileHidden shown={!notebookShown}>
        {title}
        {editor ?? listTools}
        {bodyPage ? (
          <View style={styles.fill}>{bodyPage}</View>
        ) : (
          list(
            <View style={styles.above}>
              <NotebookLine
                name={name}
                cover={spaceCoverColour(shownSpace.colour)}
                summary={notebook.summary}
                onOpen={showNotebook}
              />
            </View>,
          )
        )}
      </KeptWhileHidden>
      {notebookOpened ? (
        <KeptWhileHidden shown={notebookShown}>
          <NotebookOnItsOwn notebook={notebook} onHide={() => setNotebookShown(false)} />
        </KeptWhileHidden>
      ) : null}
    </>
  );
}

function showSpace(spaceId: string, spaces: readonly Space[]) {
  router.navigate(placeHref(placeOfSpace(spaceId, spaces)));
}

function useAskedFor(): { note?: string } {
  const { note } = useLocalSearchParams<{ note?: string }>();
  return note ? { note } : {};
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
  list: { paddingVertical: spacing.medium, maxWidth: sizes.column },
  above: { marginBottom: spacing.large },
});
