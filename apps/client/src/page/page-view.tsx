import { dropOnDayPage, type PageSize } from "@foyer/shared";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ReactNode, useMemo, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Skia } from "react-native-skia";
import { type BorrowedSticker, drawnOnPage } from "../calendar/day-stickers";
import { spacing } from "../design/tokens";
import { InkDrawing, InkFromPages } from "../ink/ink-drawing";
import { useFollowInk, usePageInk } from "../ink/page-ink";
import { PagePencil } from "../ink/page-pencil";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { useCovered, useInFront } from "../shell/in-front";
import { archivedSpaceOf } from "../sync/household-sync";
import { useLivePage } from "../sync/use-live-page";
import { stickerTickedBy } from "../tasks/task-lists";
import { useTick } from "../tasks/ticking";
import { useLaidOutText } from "../text/laid-out-text";
import { PageText } from "../text/page-text";
import { TextAcross, textTakesBar } from "../text/text-bar";
import { TextDrawing } from "../text/text-drawing";
import { useTextEditing } from "../text/text-editing";
import { blocksIn, showsWithin } from "../text/text-groups";
import type { LaidOutGroup, ShownGroup } from "../text/text-layout";
import { notebookRuling } from "./notebook-ruling";
import { describePage, type OpenPage, pageIdOf, sizeOf } from "./open-page";
import type { Bound, Ruling } from "./page-drawing";
import { boxesShownOn, type PageInBox } from "./page-in-box";
import { PageSheet } from "./page-sheet";
import { PageStickers } from "./page-stickers";
import {
  HeldTools,
  PageToolPictures,
  PageToolsMenu,
  type ToolMenu,
  useToolsCompact,
  useToolsHeld,
} from "./page-tools";
import { markersOn } from "./presence";
import { PresenceMarkers } from "./presence-markers";
import type { Point } from "./sheet-camera";
import { StickOnPage } from "./stick-on-page";
import { stickersOn } from "./sticker-layout";

const SceneHooks: typeof import("./scene-hooks").SceneHooks | null = __DEV__
  ? require("./scene-hooks").SceneHooks
  : null;

type PageViewProps = {
  page: OpenPage;
  /** What's printed on the page, such as a calendar's grid. An item's page prints its guides. */
  ruling?: Ruling;
  /** How the page lies open in its notebook, when it's a notebook's. */
  bound?: Bound;
  /** Called with the item of a sticker that's tapped. */
  onOpenItem?: (itemId: string) => void;
  /** Called when the page itself is tapped, rather than something on it, in its own points. */
  onTapPage?: (at: Point) => void;
  /** Stickers of other pages drawn on this one, such as a week's days' stickers on its page, which
   *  can be tapped and ticked, but not moved. */
  borrowed?: readonly BorrowedSticker[];
  /** Other pages shown on this one, each within one of its boxes, cut off at its edges, such as a
   *  week's days' in their columns: their ink, under this page's own, and their text, stacked with
   *  this page's. A stroke written wholly within a box goes on its page, and the eraser erases the
   *  ink of either. Text typed within a box goes on its page too, and stays within the box. Keep
   *  it the same while it doesn't change. */
  inBoxes?: readonly PageInBox[];
  /** Views printed on the page under its stickers, laid out in its own points. */
  children?: ReactNode;
  /** Views the view draws around the page and over everything on it, rather than on it, such as
   *  the hours beside a day and the line of now, laid out in its own points. */
  around?: ReactNode;
  /** Whether this device is on the page, where others see it and whose ink it pulls first: unless
   *  another page shown beside it is, whose view then hears `onPointed` when this one is touched or
   *  pointed at, to move onto it. */
  on?: boolean;
  onPointed?: () => void;
  /** Whether the page's tools show, such as Add text, in what holds them around it, such as the
   *  bar of a page beside a list or the view's title row. */
  withTools?: boolean;
};

/** A page as everyone on it sees it: what's printed on it, its text, its stickers, which can be
 *  moved, ticked and tapped, its ink, which the Apple Pencil writes and erases on the iPad, and
 *  where others are pointing. It's drawn only while in front, and this device is on the page only
 *  while no layer lies in front of it. */
export function PageView(props: PageViewProps) {
  const covered = useCovered();
  if (!useInFront()) return null;
  return <PageIfOnDevice {...props} on={(props.on ?? true) && !covered} />;
}

function PageIfOnDevice(props: PageViewProps) {
  const { sync } = useHousehold();
  const pageId = pageIdOf(props.page);
  return sync.canOpenPage(pageId) ? <ShownPage {...props} /> : <PageNotOnDevice {...props} />;
}

function PageNotOnDevice({ page, on = true }: PageViewProps) {
  const { state, sync } = useHousehold();
  useFollowInk(pageIdOf(page), sync, on);
  return (
    <View style={styles.notOnDevice}>
      <Text>
        {describePage(page, state)} isn't on this iPad. It opens once the iPad is back online.
      </Text>
    </View>
  );
}

function ShownPage({
  page,
  ruling,
  bound,
  onOpenItem,
  onTapPage,
  borrowed = [],
  inBoxes = noBoxes,
  children,
  around,
  on = true,
  onPointed,
  withTools = true,
}: PageViewProps) {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const held = useToolsHeld();
  const compact = useToolsCompact();
  const [stickingOn, setStickingOn] = useState<string | null>(null);
  const [toolOpen, setToolOpen] = useState<ToolMenu | null>(null);
  const pageId = pageIdOf(page);
  useLivePage(sync.live, pageId, on);
  const live = useSyncExternalStore(sync.live.subscribe, sync.live.getState);
  const markers = live.pageId === pageId ? markersOn(live.here, state.members) : [];
  const size = sizeOf(page, state.pages);
  const guides = page.kind === "item" ? sync.guidesOf(pageId) : null;
  const { width, height } = size;
  const printed = useMemo(
    () => ruling ?? (guides ? notebookRuling(guides, { width, height }) : undefined),
    [ruling, guides, width, height],
  );
  const turned = bound?.turned;
  const open = useMemo(() => (turned === undefined ? undefined : { turned }), [turned]);
  const laidOut = useLaidOutText(
    [pageId, ...inBoxes.map((each) => each.pageId)],
    state.textGroups,
    state.textBlocks,
  );
  const text = useMemo(
    () => shownText(laidOut, pageId, size, inBoxes),
    [laidOut, pageId, size, inBoxes],
  );
  const pageItem = page.kind === "item" ? state.items.get(page.itemId) : undefined;
  const archived = pageItem !== undefined && archivedSpaceOf(state, pageItem) !== undefined;
  const editing = useTextEditing(pageId, size, state, sync, archived, inBoxes);
  const ink = usePageInk(pageId, state.strokes, sync, on, inBoxes);
  const inkDrawing = useMemo(
    () => (
      <>
        <InkFromPages skia={Skia} shown={ink.shownFrom} />
        <InkDrawing skia={Skia} strokes={ink.shown} />
      </>
    ),
    [ink.shown, ink.shownFrom],
  );
  const [moving, setMoving] = useState<{ groupId: string; by: Point } | null>(null);
  const editedBlocks = editing.groupId ? blocksIn(editing.groupId, state.textBlocks) : [];
  const focusedBlock = editedBlocks.find(({ id }) => id === editing.focusedBlockId);
  const split = () => {
    const edited = text.find(({ group }) => group.id === editing.groupId);
    const top = edited?.blocks.find(({ id }) => id === editing.focusedBlockId)?.top ?? 0;
    if (!edited) return;
    const y = Math.min(edited.group.y + top + 24, edited.box.height - 12);
    editing.split({ x: edited.group.x, y });
  };
  const tapPage = (at: Point) => {
    if (editing.placing) editing.place(at);
    else if (editing.groupId !== null) editing.finish();
    else onTapPage?.(at);
  };
  const completions = [...state.completions.values()];
  const shown = new Map(borrowed.map((each) => [each.sticker.id, each]));
  const drawn = (sticker: Sticker) =>
    shown.get(sticker.id) === undefined
      ? drawnOnPage(sticker, state.items.get(sticker.itemId), size)
      : { at: sticker, reach: shown.get(sticker.id)?.reach ?? null };
  const select = (stickerId: string) => {
    const itemId = state.stickers.get(stickerId)?.itemId;
    if (itemId !== undefined) onOpenItem?.(itemId);
  };
  const move = (stickerId: string, to: Point) => {
    const sticker = state.stickers.get(stickerId);
    if (!sticker || shown.has(stickerId)) return;
    if (sticker.occurrence === "") {
      sync.moveSticker(stickerId, to.x, to.y);
      return;
    }
    const dropped = dropOnDayPage(pageId, size, to.y);
    if (dropped) sync.moveOnDayPage(stickerId, dropped.time);
  };
  const freshNote = page.kind === "item" ? sync.freshNoteOf(page.itemId) : undefined;
  const takesReferences = pageItem !== undefined ? !archived : freshNote !== undefined;
  const tickSticker = (sticker: Sticker, done: boolean) => {
    const item = state.items.get(sticker.itemId);
    const onDay = item?.repeat && sticker.occurrence !== "" ? sticker.occurrence : undefined;
    tick(sticker.itemId, done, done ? undefined : onDay);
  };

  const sheet = (
    <PageSheet
      key={pageId}
      size={size}
      ruling={printed}
      bound={open}
      drawn={
        <TextDrawing
          groups={text
            .filter(({ group }) => group.id !== editing.groupId)
            .map(({ box, ...shown }) =>
              shown.group.pageId === pageId ? shown : { ...shown, box },
            )}
          page={size}
          moved={moving}
        />
      }
      label={describePage(page, state)}
      onPoint={({ x, y }) => (on ? sync.live.point(x, y) : onPointed?.())}
      onTap={tapPage}
      ink={inkDrawing}
      pencil={
        archived ? undefined : (
          <PagePencil
            pageId={pageId}
            strokes={ink.onPage}
            inkFrom={ink.from}
            sync={sync}
            onErasing={ink.setErasing}
          />
        )
      }
      around={around}
    >
      {children}
      <PageText groups={text} blocks={editedBlocks} editing={editing} onDragging={setMoving} />
      <PageStickers
        pageId={pageId}
        stickers={[
          ...stickersOn(pageId, state.stickers.values()),
          ...borrowed.map(({ sticker }) => sticker),
        ]}
        items={state.items}
        tickedBy={(sticker) => {
          const by = stickerTickedBy(sticker, state.items.get(sticker.itemId), completions);
          return by === null ? null : memberColour(by, state.members);
        }}
        isFixed={(sticker) => {
          const item = state.items.get(sticker.itemId);
          return item !== undefined && archivedSpaceOf(state, item) !== undefined;
        }}
        isPinned={(sticker) => shown.has(sticker.id)}
        page={size}
        placeOf={(sticker) => drawn(sticker).at}
        reachOf={(sticker) => drawn(sticker).reach}
        onSelect={select}
        onMove={move}
        onTick={tickSticker}
      />
      <PresenceMarkers markers={markers} />
    </PageSheet>
  );

  const writable = withTools && !archived;
  const stickOn = takesReferences && page.kind === "item" ? page.itemId : undefined;
  const stick = () => setStickingOn(pageId);
  const focusedKind = focusedBlock ? editing.typedOf(focusedBlock).kind : null;
  const textInBar = writable && textTakesBar(editing);

  const tools = {
    editing: writable ? editing : undefined,
    guidesOf: stickOn ? pageId : undefined,
    onStick: stickOn ? stick : undefined,
  };

  return (
    <View style={styles.fill}>
      {held && (writable || stickOn) ? (
        <HeldTools
          whole={textInBar}
          tools={
            textInBar ? (
              <TextAcross editing={editing} focusedKind={focusedKind} onSplit={split} />
            ) : compact ? (
              <PageToolsMenu
                {...tools}
                open={toolOpen !== null}
                onOpen={(open) => setToolOpen(open ? "all" : null)}
              />
            ) : (
              <PageToolPictures {...tools} open={toolOpen} onOpen={setToolOpen} />
            )
          }
        />
      ) : null}
      {sheet}
      {stickOn && stickingOn === pageId ? (
        <StickOnPage
          key={`sticking on ${pageId}`}
          pageId={pageId}
          itemId={stickOn}
          onClose={() => setStickingOn(null)}
        />
      ) : null}
      {SceneHooks && on ? <SceneHooks page={page} inBoxes={inBoxes} /> : null}
    </View>
  );
}

const noBoxes: readonly PageInBox[] = [];

/** The text groups a page shows, each within its box: the page's own, on the whole page, and those
 *  of the pages it shows in its boxes that show there, in the order they're laid out. */
function shownText(
  laidOut: readonly LaidOutGroup[],
  pageId: string,
  page: PageSize,
  inBoxes: readonly PageInBox[],
): ShownGroup[] {
  const boxes = boxesShownOn(pageId, page, inBoxes);
  return laidOut.flatMap((group) => {
    const box = boxes.get(group.group.pageId);
    return box && showsWithin(group.group, box) ? [{ ...group, box }] : [];
  });
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  notOnDevice: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.extraLarge,
  },
});
