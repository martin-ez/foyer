import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { NotebookLine } from "../notebook/notebook-line";
import { NewNote, NotebookOnPhone, SpreadNotebookTitle } from "../notebook/notebook-screen";
import { useNotebook } from "../notebook/use-notebook";
import { PageBesideList } from "../page/page-beside-list";
import { CaptureAtFoot } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { KeptWhileHidden } from "../shell/in-front";
import { useOpenItem } from "../shell/layers";
import { placeHref, placeOfSpace } from "../shell/places";
import { RisingLayer } from "../shell/rising-layer";
import { TitleRow } from "../shell/title-row";
import { SpacesPanel } from "../sync/spaces-panel";
import { spaceTree, whoTicked } from "../tasks/task-lists";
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
  return (
    <>
      {(opened.includes(spaceId) ? opened : [...opened, spaceId]).map((id) => (
        <KeptWhileHidden key={id} shown={id === spaceId}>
          <SpaceScreen spaceId={id} />
        </KeptWhileHidden>
      ))}
    </>
  );
}

/** The Inbox's view, once the household has said which space it is. */
export function InboxKeptOpen({ inboxId }: { inboxId: string | undefined }) {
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
  return <SpaceScreen spaceId={inboxId} />;
}

function SpaceScreen({ spaceId }: { spaceId: string }) {
  const { member, state, sync } = useHousehold();
  const layout = useLayout();
  const { wide, margin } = layout;
  const [panel, setPanel] = useState<SpacePanel | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [holding, setHolding] = useState(false);
  const [spread, setSpread] = useState(false);
  const [notebookShown, setNotebookShown] = useState(false);
  const [notebookOpened, setNotebookOpened] = useState(notebookShown);
  if (notebookShown && !notebookOpened) setNotebookOpened(true);
  const tick = useTick();
  const open = useOpenItem();
  const notebook = useNotebook(spaceId, { onOpenItem: open });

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
  const spreadNow = wide && spread && notebook.onPage;
  const saysWhoSees = !wide || shownSpace.kind === SpaceKind.INBOX;
  const subtitle = archived
    ? "Archived · restore it to change it"
    : saysWhoSees
      ? describeWhoSees(shownSpace)
      : undefined;
  const showNotebook = () => {
    notebook.reopen();
    setNotebookShown(true);
  };

  const title = (
    <TitleRow
      title={name}
      subtitle={subtitle}
      beside={archived ? undefined : <SpaceChips space={shownSpace} members={state.members} />}
    >
      {archived ? (
        <Button title="Restore" look="ink" onPress={() => sync.restoreSpace(spaceId)} />
      ) : (
        <SpaceMenu space={shownSpace} sync={sync} />
      )}
    </TitleRow>
  );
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
          carries={!archived}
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
      <View style={styles.fill}>
        <PageBesideList
          kind="notebook"
          title={
            spreadNow ? (
              <SpreadNotebookTitle notebook={notebook} onBringListBack={() => setSpread(false)} />
            ) : (
              title
            )
          }
          list={
            <>
              {listTools}
              {list()}
              {spreadNow ? null : <CaptureAtFoot inset={margin} />}
            </>
          }
          page={notebook.size}
          where={notebook.where}
          turning={notebook.turning}
          spread={spreadNow}
          onSpread={setSpread}
          onTurn={notebook.onTurn}
          next={notebook.next}
          cover={notebook.cover}
        >
          {notebook.page}
        </PageBesideList>
        {spreadNow && notebook.writable ? <NewNote notebook={notebook} /> : null}
      </View>
    );
  }

  return (
    <RisingLayer
      open={notebookShown}
      under={
        <>
          {title}
          {listTools}
          {list(
            <View style={styles.above}>
              <NotebookLine
                name={name}
                cover={
                  shownSpace.kind === SpaceKind.INBOX ? null : spaceCoverColour(shownSpace.colour)
                }
                summary={notebook.summary}
                onOpen={showNotebook}
              />
            </View>,
          )}
        </>
      }
    >
      {notebookOpened ? (
        <NotebookOnPhone notebook={notebook} onBack={() => setNotebookShown(false)} />
      ) : null}
    </RisingLayer>
  );
}

function showSpace(spaceId: string, spaces: readonly Space[]) {
  router.navigate(placeHref(placeOfSpace(spaceId, spaces)));
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
  list: { paddingVertical: spacing.medium, maxWidth: sizes.column },
  above: { marginBottom: spacing.large },
});
