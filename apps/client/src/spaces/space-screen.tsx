import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  memo,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { ShareCalendarReminder } from "../calendar/google-calendar-views";
import type { Place } from "../cards/card-contents";
import { Button } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { pile, sizes, spacing } from "../design/tokens";
import { NotebookCard } from "../notebook/notebook-card";
import { NewNote, NotebookOnPhone, SpreadNotebookTitle } from "../notebook/notebook-screen";
import { describeNotebook } from "../notebook/notes";
import { useNotebook } from "../notebook/use-notebook";
import { DeskBeforeList, PageBesideList, type Spread } from "../page/page-beside-list";
import { CaptureAtFoot, CaptureFrom } from "../shell/capture-place";
import { DragScrollView } from "../shell/drag-scroll";
import { useHousehold } from "../shell/household";
import { KeptWhileHidden, useInFront, ViewPlaceContext } from "../shell/in-front";
import { useOpenItem } from "../shell/layers";
import { PapersOverList } from "../shell/papers-over-list";
import { clearOfPile } from "../shell/pile-places";
import { useLayOnArrival } from "../shell/place-swipe";
import { Printed } from "../shell/printed";
import { TitleRow } from "../shell/title-row";
import { ListSections } from "../tasks/list-sections";
import { currentOccurrence } from "../tasks/repeats";
import { SpaceList } from "../tasks/space-list";
import { TaskList } from "../tasks/task-list";
import { spaceTree, tickedSinceShown, whoTicked } from "../tasks/task-lists";
import { useTick } from "../tasks/ticking";
import { HandleRoom, reachForHandle } from "../text/handle-room";
import { spaceCoverColour } from "./space-colours";
import { SpaceChips, SpaceMenu } from "./space-tools";

/** The views of the spaces opened at their own addresses, each kept with its state while another
 *  is shown, showing the space `spaceId`'s. */
export function SpacesKeptOpen({ spaceId }: { spaceId: string }) {
  const [opened, setOpened] = useState<readonly string[]>([spaceId]);
  if (!opened.includes(spaceId)) setOpened([...opened, spaceId]);
  return (
    <>
      {(opened.includes(spaceId) ? opened : [...opened, spaceId]).map((id) => (
        <KeptWhileHidden key={id} shown={id === spaceId}>
          <SpacePlace spaceId={id}>
            <SpaceScreen spaceId={id} />
          </SpacePlace>
        </KeptWhileHidden>
      ))}
    </>
  );
}

/** The Inbox's view, once the household has said which space it is. */
export function InboxKeptOpen({ inboxId }: { inboxId: string | undefined }) {
  return (
    <ViewPlaceContext value={inbox}>
      {inboxId ? (
        <SpaceScreen spaceId={inboxId} />
      ) : (
        <View style={styles.fill}>
          <TitleRow title="Inbox" />
          <View style={styles.empty}>
            <Text style={styles.line}>Waiting for the household's spaces…</Text>
          </View>
        </View>
      )}
    </ViewPlaceContext>
  );
}

const inbox = { kind: "inbox" } as const;

function SpacePlace({ spaceId, children }: { spaceId: string; children: ReactNode }) {
  const place = useMemo((): Place => ({ kind: "space", spaceId }), [spaceId]);
  return <ViewPlaceContext value={place}>{children}</ViewPlaceContext>;
}

const SpaceScreen = memo(function SpaceScreen({ spaceId }: { spaceId: string }) {
  const { member, state, sync } = useHousehold();
  const layout = useLayout();
  const { wide, margin } = layout;
  const [holding, setHolding] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const [spread, setSpread] = useState<Spread>("beside");
  const [notebookShown, setNotebookShown] = useState(false);
  const open = useOpenItem();
  const notebook = useNotebook(spaceId, { onOpenItem: open });
  const [laidWide, setLaidWide] = useState(wide);
  if (laidWide !== wide) {
    setLaidWide(wide);
    if (!wide) setNotebookShown(notebook.shown !== undefined || spread !== "beside");
  }
  useLayOnArrival(() => {
    if (wide || notebookShown) return;
    notebook.reopen();
    setNotebookShown(true);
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
  const spreadNow = wide && spread !== "beside" && notebook.onPage;

  const title = (
    <TitleRow
      title={name}
      beside={archived ? undefined : <SpaceChips space={shownSpace} members={state.members} />}
    >
      {archived ? (
        <Button title="Restore" look="ink" onPress={() => sync.restoreSpace(spaceId)} />
      ) : (
        <SpaceMenu space={shownSpace} memberId={member.id} members={state.members} sync={sync} />
      )}
    </TitleRow>
  );
  const list = (
    <Printed>
      {archived ? null : <ShareCalendarReminder space={shownSpace} />}
      <ListScroller
        ref={scroller}
        margin={margin}
        bottom={wide ? margin * 2 + sizes.capture.wide : clearOfPile}
        holding={holding}
      >
        {shownSpace.kind === SpaceKind.INBOX ? (
          <>
            <SpaceTasks
              spaceId={spaceId}
              heading={name}
              archived={archived}
              scrollsIn={scroller}
              onOpenTask={open}
              onHolding={setHolding}
            />
            <ListSections spaceId={spaceId} />
          </>
        ) : (
          <SpaceList
            spaceId={spaceId}
            name={name}
            archived={archived}
            showDone={shownSpace.showDone}
          />
        )}
      </ListScroller>
    </Printed>
  );

  if (wide) {
    return (
      <View style={styles.fill}>
        <CaptureFrom spaceId={spaceId} />
        <PageBesideList
          kind="notebook"
          title={spreadNow ? <SpreadNotebookTitle notebook={notebook} /> : title}
          list={
            <>
              {list}
              {spreadNow ? null : <CaptureAtFoot inset={margin} />}
            </>
          }
          page={notebook.size}
          name={notebook.name}
          where={notebook.where}
          turning={notebook.turning}
          onSpread={setSpread}
          onTurn={notebook.onTurn}
          next={notebook.next}
          cover={notebook.cover}
        >
          {notebook.page}
        </PageBesideList>
        {spreadNow && spread !== "edge" && notebook.writable ? (
          <NewNote notebook={notebook} />
        ) : null}
      </View>
    );
  }

  const cover = shownSpace.kind === SpaceKind.INBOX ? null : spaceCoverColour(shownSpace.colour);
  const line = describeNotebook(notebook.summary);
  return (
    <>
      <CaptureFrom spaceId={spaceId} />
      <PapersOverList
        papers={notebookPaper}
        home="notebook"
        besideList="notebook"
        onDesk={notebookShown ? "notebook" : null}
        words={{ notebook: { name: "Notebook", line } }}
        card={(_, width) => <NotebookCard cover={cover} line={line} width={width} />}
        cardWidth={pile.notebook.width}
        list={
          <>
            {title}
            {list}
          </>
        }
        paperView={() => <NotebookOnPhone notebook={notebook} />}
        onTake={notebook.reopen}
        onLay={(paper) => setNotebookShown(paper !== null)}
      />
    </>
  );
});

function ListScroller({
  ref,
  margin,
  bottom,
  holding,
  children,
}: {
  ref: RefObject<ScrollViewInstance | null>;
  margin: number;
  bottom: number;
  holding: boolean;
  children: ReactNode;
}) {
  const reach = reachForHandle(margin, use(DeskBeforeList));
  return (
    <HandleRoom value={margin + reach}>
      <DragScrollView
        ref={ref}
        style={{ marginLeft: -reach }}
        contentContainerStyle={[
          styles.list,
          { paddingLeft: margin + reach, paddingRight: margin, paddingBottom: bottom },
          { maxWidth: sizes.column + reach },
        ]}
        scrollEnabled={!holding}
      >
        {children}
      </DragScrollView>
    </HandleRoom>
  );
}

function SpaceTasks({
  spaceId,
  heading,
  archived,
  scrollsIn,
  onOpenTask,
  onHolding,
}: {
  spaceId: string;
  heading: string;
  archived: boolean;
  scrollsIn: RefObject<HostInstance | null>;
  onOpenTask: (itemId: string) => void;
  onHolding: (holding: boolean) => void;
}) {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const inFront = useInFront();
  const repeatingShown = useRef(new Map<string, Item>());
  const kept = inFront
    ? tickedSinceShown(repeatingShown.current, state.items, state.completions.values())
    : new Map<string, { item: Item; doneBy: string }>();
  const tasks = spaceTree(
    spaceId,
    [...state.items.values()].map((item) => kept.get(item.id)?.item ?? item),
  );
  const ticked = new Map([
    ...whoTicked(state.items, state.completions.values()),
    ...[...kept].map(([id, { doneBy }]) => [id, doneBy] as const),
  ]);
  const onTick = (itemId: string, ticking: boolean) => {
    const was = kept.get(itemId)?.item;
    tick(itemId, ticking, was ? currentOccurrence(was) : undefined);
  };
  useEffect(() => {
    const repeating = tasks.flatMap(({ item }) => (item.repeat === "" ? [] : [item]));
    repeatingShown.current = new Map(inFront ? repeating.map((item) => [item.id, item]) : []);
  });

  return (
    <TaskList
      heading={heading}
      headingShown={false}
      tasks={tasks}
      ticked={ticked}
      members={state.members}
      onOpenTask={onOpenTask}
      onTick={onTick}
      onMove={archived ? undefined : (itemId, after) => sync.moveInList(itemId, after)}
      carries={!archived}
      scrollsIn={scrollsIn}
      onHolding={onHolding}
    />
  );
}

const notebookPaper = ["notebook"] as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
  list: { flexGrow: 1, paddingTop: spacing.medium, maxWidth: sizes.column },
});
