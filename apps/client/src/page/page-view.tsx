import { dropOnDayPage } from "@foyer/shared";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Skia } from "react-native-skia";
import { type BorrowedSticker, drawnOnPage } from "../calendar/day-stickers";
import { spacing } from "../design/tokens";
import { InkDrawing } from "../ink/ink-drawing";
import { useFollowInk, usePageInk } from "../ink/page-ink";
import { InkBar, PagePencil } from "../ink/page-pencil";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { useCovered, useInFront } from "../shell/in-front";
import { archivedSpaceOf, canOpenPage } from "../sync/household-sync";
import { useLivePage } from "../sync/use-live-page";
import { stickerTickedBy } from "../tasks/task-lists";
import { useTick } from "../tasks/ticking";
import { PageText } from "../text/page-text";
import { TextAcross, TextBar, textTakesBar } from "../text/text-bar";
import { TextDrawing } from "../text/text-drawing";
import { useTextEditing } from "../text/text-editing";
import { useTextFonts } from "../text/text-fonts";
import { blocksIn, groupsOn } from "../text/text-groups";
import { disposeGroup, hasEmoji, type LaidOutGroup, layOutGroup } from "../text/text-layout";
import { GuidesPicker } from "./guides-picker";
import { notebookRuling } from "./notebook-ruling";
import { describePage, type OpenPage, pageIdOf, sizeOf } from "./open-page";
import type { Bound, Ruling } from "./page-drawing";
import { PageSheet } from "./page-sheet";
import { PageStickers } from "./page-stickers";
import { HeldTools, PageToolPictures, type ToolMenu, useToolsHeld } from "./page-tools";
import { markersOn } from "./presence";
import { PresenceMarkers } from "./presence-markers";
import type { Point } from "./sheet-camera";
import { StickBar, StickOnPage } from "./stick-on-page";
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
  /** Views printed on the page under its stickers, laid out in its own points. */
  children?: ReactNode;
  /** Views the view draws around the page and over everything on it, rather than on it, such as
   *  the hours beside a day and the line of now, laid out in its own points. */
  around?: ReactNode;
  /** Whether this device is on the page, where others see it and its new ink arrives as it's
   *  written: unless another page shown beside it is, whose view then hears `onPointed` when this
   *  one is touched or pointed at, to move onto it. */
  on?: boolean;
  onPointed?: () => void;
  /** Whether the page's tools show, such as Add text: in the bar around it that holds them, as a
   *  page beside a list's does, or in bars of its own above it. */
  bars?: boolean;
};

/** A page as everyone on it sees it: what's printed on it, its text, its stickers, which can be
 *  moved, ticked and tapped, its ink, which the Apple Pencil writes and erases on the iPad, and
 *  where others are pointing, with its tools in the bar around it that holds them, or above it. It's drawn only while in front, and this device is on the page only
 *  while no layer lies in front of it. */
export function PageView(props: PageViewProps) {
  const covered = useCovered();
  if (!useInFront()) return null;
  return <PageIfOnDevice {...props} on={(props.on ?? true) && !covered} />;
}

function PageIfOnDevice(props: PageViewProps) {
  const { state } = useHousehold();
  const pageId = pageIdOf(props.page);
  return canOpenPage(state, pageId) ? <ShownPage {...props} /> : <PageNotOnDevice {...props} />;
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
  children,
  around,
  on = true,
  onPointed,
  bars = true,
}: PageViewProps) {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const held = useToolsHeld();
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
  const text = useLaidOutText(pageId, state.textGroups, state.textBlocks);
  const pageItem = page.kind === "item" ? state.items.get(page.itemId) : undefined;
  const archived = pageItem !== undefined && archivedSpaceOf(state, pageItem) !== undefined;
  const editing = useTextEditing(pageId, size, state, sync, archived);
  const ink = usePageInk(pageId, state.strokes, sync, on);
  const inkDrawing = useMemo(() => <InkDrawing skia={Skia} strokes={ink.shown} />, [ink.shown]);
  const [moving, setMoving] = useState<{ groupId: string; by: Point } | null>(null);
  const editedBlocks = editing.groupId ? blocksIn(editing.groupId, state.textBlocks) : [];
  const focusedBlock = editedBlocks.find(({ id }) => id === editing.focusedBlockId);
  const split = () => {
    const edited = text.find(({ group }) => group.id === editing.groupId);
    const top = edited?.blocks.find(({ id }) => id === editing.focusedBlockId)?.top ?? 0;
    if (!edited) return;
    const y = Math.min(edited.group.y + top + 24, size.height - 12);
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
          groups={text.filter(({ group }) => group.id !== editing.groupId)}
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
          <PagePencil pageId={pageId} strokes={ink.onPage} sync={sync} onErasing={ink.setErasing} />
        )
      }
      around={around}
    >
      {children}
      <PageText
        groups={text}
        blocks={editedBlocks}
        page={size}
        editing={editing}
        onDragging={setMoving}
      />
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

  const writable = bars && !archived;
  const stickOn = takesReferences && page.kind === "item" ? page.itemId : undefined;
  const stick = () => setStickingOn(pageId);
  const focusedKind = focusedBlock ? editing.typedOf(focusedBlock).kind : null;
  const textInBar = writable && textTakesBar(editing);

  return (
    <View style={styles.fill}>
      {held ? (
        writable || stickOn ? (
          <HeldTools
            whole={textInBar}
            tools={
              textInBar ? (
                <TextAcross editing={editing} focusedKind={focusedKind} onSplit={split} />
              ) : (
                <PageToolPictures
                  editing={writable ? editing : undefined}
                  guidesOf={stickOn ? pageId : undefined}
                  onStick={stickOn ? stick : undefined}
                  open={toolOpen}
                  onOpen={setToolOpen}
                />
              )
            }
          />
        ) : null
      ) : (
        <>
          {writable ? (
            <>
              <TextBar editing={editing} focusedKind={focusedKind} onSplit={split} />
              <InkBar />
            </>
          ) : null}
          {stickOn ? <StickBar onStick={stick} beside={<GuidesPicker pageId={pageId} />} /> : null}
        </>
      )}
      {sheet}
      {stickOn && stickingOn === pageId ? (
        <StickOnPage
          key={`sticking on ${pageId}`}
          pageId={pageId}
          itemId={stickOn}
          onClose={() => setStickingOn(null)}
        />
      ) : null}
      {SceneHooks && on ? <SceneHooks page={page} /> : null}
    </View>
  );
}

function useLaidOutText(
  pageId: string,
  groups: ReadonlyMap<string, TextGroup>,
  blocks: ReadonlyMap<string, TextBlock>,
): LaidOutGroup[] {
  const onPage = groupsOn(pageId, groups);
  const needsEmoji = onPage.some(({ id }) =>
    blocksIn(id, blocks).some(({ markdown }) => hasEmoji(markdown)),
  );
  const fonts = useTextFonts(needsEmoji);
  const laidOut = useMemo(() => {
    if (!fonts) return [];
    return groupsOn(pageId, groups).map((group) =>
      layOutGroup(Skia, fonts, group, blocksIn(group.id, blocks)),
    );
  }, [fonts, pageId, groups, blocks]);
  const drawn = useRef<LaidOutGroup[]>([]);
  const mounted = useRef(false);
  useEffect(() => {
    const before = drawn.current;
    drawn.current = laidOut;
    if (before === laidOut) return;
    setTimeout(() => {
      for (const group of before) disposeGroup(group);
    }, drawnPicturesLinger);
  }, [laidOut]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (mounted.current) return;
        for (const group of drawn.current) disposeGroup(group);
        drawn.current = [];
      }, drawnPicturesLinger);
    };
  }, []);
  return laidOut;
}

const drawnPicturesLinger = 1000;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  notOnDevice: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.extraLarge,
  },
});
