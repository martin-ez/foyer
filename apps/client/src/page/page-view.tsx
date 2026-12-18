import { type Box, dropOnCalendar, type PageSize, textBlockProblem } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { TextBlock } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Skia } from "react-native-skia";
import { type BorrowedSticker, drawnOnPage } from "../calendar/day-stickers";
import { type DroppedOn, moveToDayQuestion } from "../calendar/moving-to-day";
import { spaceName } from "../capture/capture-start";
import { MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { spacing } from "../design/tokens";
import { useFollowInk, usePageInk } from "../ink/page-ink";
import { PagePencil } from "../ink/page-pencil";
import { titleOf } from "../notebook/notes";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { useCovered, useInFront } from "../shell/in-front";
import { Question } from "../shell/question";
import { useOfferUndo } from "../shell/undo-message";
import { archivedSpaceOf } from "../sync/household-sync";
import type { LiveLine } from "../sync/live-lane";
import { useLivePage } from "../sync/use-live-page";
import { stickerTickedBy } from "../tasks/task-lists";
import { useTick } from "../tasks/ticking";
import { useLaidOutText } from "../text/laid-out-text";
import { type LineExtra, slashQuery } from "../text/line-choices";
import { PageText } from "../text/page-text";
import {
  offlineText,
  type TaskLines,
  type TextEditing,
  useTextEditing,
} from "../text/text-editing";
import { showsWithin } from "../text/text-groups";
import type { LaidOutGroup, ShownGroup } from "../text/text-layout";
import { useGuidesReprint } from "./guides-reprint";
import { notebookRuling } from "./notebook-ruling";
import { describePage, type OpenPage, pageIdOf, sizeOf } from "./open-page";
import { useOpenedSticker, useOpenPicture } from "./opened-picture";
import type { Bound, Ruling } from "./page-drawing";
import { boxesShownOn, type PageInBox } from "./page-in-box";
import { PageSheet } from "./page-sheet";
import { PageStickers } from "./page-stickers";
import {
  type PageSticking,
  type StickingRules,
  useNoteStickingRules,
  usePageSticking,
} from "./page-sticking";
import { useToolsHeld } from "./page-tools";
import { PaperCorner } from "./paper-corner";
import { PageTaps } from "./paper-corner-state";
import { markersOn } from "./presence";
import { PresenceMarkers } from "./presence-markers";
import { offFreePage } from "./references";
import type { Point } from "./sheet-camera";
import { type Drawn, holdsInk, StackedDrawing, sameDrawn } from "./stacked-drawing";
import { type DrawnLayer, type Stacking, stackOnPage } from "./stacking";
import { StickOnPage } from "./stick-on-page";
import { sizeOfSticker, stickersOn } from "./sticker-layout";
import { type ThingOnPage, thingsOnPage } from "./things-on-page";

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
   *  can be tapped and ticked, and on a week moved, to another day after asking. */
  borrowed?: readonly BorrowedSticker[];
  /** Other pages shown within this one's boxes, such as a week's days' in their columns: their ink,
   *  under this page's own, and their text, with its own. Ink or text put within a box goes on its
   *  page, and the eraser reaches its ink. Keep it the same while it doesn't change. */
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
  /** Whether the page is written on with what touches it, as a notebook's page is: a tap on its
   *  paper puts the caret at the margin of the row there, and a double tap sticks something. */
  typedByTap?: boolean;
  /** What a double tap on the paper sticks on a page that isn't a note's, such as a day's. */
  sticks?: StickingRules;
  /** Puts the cursor where new text would go at `at`, in the page's points, once the page can be
   *  written on, and again each time `asked` changes, unless other text is being edited: the text
   *  is made only once something is typed. */
  textWaits?: { at: Point; asked: number };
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
  borrowed = noBorrowed,
  inBoxes = noBoxes,
  children,
  around,
  on = true,
  onPointed,
  typedByTap = false,
  sticks: sticksHere,
  textWaits,
}: PageViewProps) {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const held = useToolsHeld();
  const [stickingOn, setStickingOn] = useState<string | null>(null);
  const [taps] = useState(() => new PageTaps());
  const pageId = pageIdOf(page);
  useLivePage(sync.live, pageId, on);
  const live = useSyncExternalStore(sync.live.subscribe, sync.live.getPageState);
  const markers = live.pageId === pageId ? markersOn(live.here, state.members) : [];
  const { width, height } = sizeOf(page, state.pages);
  const size = useMemo(() => ({ width, height }), [width, height]);
  const reprint = useGuidesReprint(
    pageId,
    page.kind === "item" && !ruling ? sync.guidesOf(pageId) : null,
    size,
  );
  const guides = reprint.printed;
  const printed = useMemo(
    () => ruling ?? (guides ? notebookRuling(guides, { width, height }) : undefined),
    [ruling, guides, width, height],
  );
  const turned = bound?.turned;
  const open = useMemo(() => (turned === undefined ? undefined : { turned }), [turned]);
  const blocks = useMemo(
    () => withLiveText(state.textBlocks, live.pageId === pageId ? live.liveLines : noLiveLines),
    [state.textBlocks, live.pageId, live.liveLines, pageId],
  );
  const laidOut = useLaidOutText(
    [pageId, ...inBoxes.map((each) => each.pageId)],
    state.textGroups,
    blocks,
  );
  const text = useMemo(
    () => shownText(laidOut, pageId, size, inBoxes),
    [laidOut, pageId, size, inBoxes],
  );
  const pageItem = page.kind === "item" ? state.items.get(page.itemId) : undefined;
  const archived = pageItem !== undefined && archivedSpaceOf(state, pageItem) !== undefined;
  const freshNote = page.kind === "item" ? sync.freshNoteOf(page.itemId) : undefined;
  const takesReferences = pageItem !== undefined ? !archived : freshNote !== undefined;
  const sticks = takesReferences && page.kind === "item";
  const spaceId = pageItem?.spaceId ?? freshNote?.spaceId;
  const blanks = typedByTap && sticks && spaceId !== undefined;
  const takesText = page.kind === "item";
  const sticking = useRef<PageSticking | null>(null);
  const latestEditing = useRef<TextEditing | null>(null);
  const extras = useMemo((): readonly LineExtra[] => {
    if (!sticks) return [];
    const stickSomething: LineExtra = {
      name: "Stick something",
      picture: "sticker",
      act: () => {
        const lineId = latestEditing.current?.typing.caretLineId;
        const taken = blanks && lineId ? latestEditing.current?.takeLine(lineId) : null;
        if (!taken || !sticking.current) {
          setStickingOn(pageId);
          return;
        }
        const typed = slashQuery(taken.words) === null;
        const { words, putBack } = typed ? taken : { words: "", putBack: null };
        sticking.current.stickFrom(taken.corner, { words, makeFirst: true, putBack });
      },
    };
    return [stickSomething];
  }, [sticks, blanks, pageId]);
  const tasks = useMemo(
    (): TaskLines | undefined =>
      blanks
        ? {
            topOf: (groupId, lineId) =>
              text.find(({ group }) => group.id === groupId)?.blocks.find(({ id }) => id === lineId)
                ?.top ?? 0,
            take: ({ words, corner, putBack }) =>
              sticking.current?.stickFrom(corner, { words, makeFirst: true, putBack }),
          }
        : undefined,
    [blanks, text],
  );
  const onGuides = page.kind === "item";
  const editing = useTextEditing(
    pageId,
    size,
    state,
    sync,
    live,
    archived || !takesText,
    inBoxes,
    extras,
    onGuides,
    tasks,
  );
  latestEditing.current = editing;
  const ink = usePageInk(pageId, state.strokes, sync, on, inBoxes);
  const waits = useRef({ editing, at: textWaits?.at });
  waits.current = { editing, at: textWaits?.at };
  const asked = textWaits?.asked;
  const { editable } = editing;
  useEffect(() => {
    const { editing, at } = waits.current;
    if (asked === undefined || at === undefined || !editable) return;
    if (editing.groupId !== null && editing.waiting === null) return;
    editing.waitAt(at);
  }, [asked, editable]);
  const [moving, setMoving] = useState<{ groupId: string; by: Point } | null>(null);
  const [askingMove, setAskingMove] = useState<
    (DroppedOn & { stickerId: string; at: Point }) | null
  >(null);
  const [landing, setLanding] = useState<(DroppedOn & { itemId: string; from: Point }) | null>(
    null,
  );
  const askedAbout = useRef<string | null>(null);
  const offer = useOfferUndo();
  const openPicture = useOpenPicture();
  const openedSticker = useOpenedSticker();
  const tapPage = (at: Point) => {
    taps.tapped(at);
    if (blank.open) {
      blank.drop();
      return;
    }
    if (typedByTap) {
      if (editing.editable) editing.waitAt(at);
      else if (!archived) offer({ message: offlineText });
      return;
    }
    if (editing.groupId !== null) editing.finish();
    else onTapPage?.(at);
  };
  const completions = [...state.completions.values()];
  const shown = new Map(borrowed.map((each) => [each.sticker.id, each]));
  const movesBorrowed = page.kind === "week";
  const drawn = useMemo(() => {
    const placed = new Map(borrowed.map((each) => [each.sticker.id, each]));
    return (sticker: Sticker) => {
      const borrowedHere = placed.get(sticker.id);
      return borrowedHere === undefined
        ? drawnOnPage(sticker, state.items.get(sticker.itemId), size)
        : { at: sticker, reach: borrowedHere.reach ?? null };
    };
  }, [borrowed, state.items, size]);
  const stickers = useMemo(
    () => [
      ...stickersOn(pageId, state.stickers.values()),
      ...borrowed.map(({ sticker }) => sticker),
    ],
    [pageId, state.stickers, borrowed],
  );
  const movingId = moving?.groupId ?? null;
  const picturesHere = state.picturesHere;
  const waiting = useMemo(
    () => (sticker: Sticker) =>
      sticker.kind === StickerKind.IMAGE && picturesHere.get(sticker.imageId)?.waiting === true,
    [picturesHere],
  );
  const stacking = useMemo(
    () =>
      stackOnPage(
        thingsOnPage({
          pageId,
          stickers,
          placeOf: (sticker) => drawn(sticker).at,
          reachOf: (sticker) => drawn(sticker).reach,
          sizeOf: (sticker) => sizeOfSticker(sticker, pageId, waiting(sticker)),
          strokes: ink.shown,
          strokesFrom: ink.shownFrom,
          text: text.filter(({ group }) => group.id !== editing.groupId && group.id !== movingId),
        }),
      ),
    [pageId, stickers, drawn, waiting, ink.shown, ink.shownFrom, text, editing.groupId, movingId],
  );
  const runs = useKeptLayers(stacking, size);
  const noteRules = useNoteStickingRules({
    pageId,
    pageItemId: page.kind === "item" ? page.itemId : "",
    spaceId: spaceId ?? "",
    state,
    sync,
  });
  const rules = archived ? null : (sticksHere ?? (blanks ? noteRules : null));
  const blank = usePageSticking({
    pageId,
    page: size,
    level: stacking.top + 1,
    rules,
    sync,
  });
  sticking.current = blanks ? blank : null;
  const movedText = text.find(({ group }) => group.id === movingId);
  const lifted = useMemo<DrawnLayer | null>(() => {
    if (!movedText || !moving) return null;
    const { box, group } = movedText;
    const shown: Drawn =
      group.pageId === pageId
        ? { text: movedText, by: moving.by }
        : { text: movedText, box, by: moving.by };
    const drawn = <StackedDrawing skia={Skia} drawn={[shown]} page={size} />;
    return { level: stacking.top, drawn, live: true };
  }, [movedText, moving, pageId, size, stacking.top]);
  const layers = useMemo(() => (lifted ? [...runs, lifted] : runs), [runs, lifted]);
  const levelOf = (key: string) => stacking.levelOf.get(key) ?? 0;
  const select = (stickerId: string, from: Box) => {
    if (blank.open) {
      blank.drop();
      return;
    }
    const sticker = state.stickers.get(stickerId);
    if (sticker?.kind !== StickerKind.IMAGE) {
      if (sticker) onOpenItem?.(sticker.itemId);
      return;
    }
    const space = state.spaces.find(({ id }) => id === spaceId);
    const where = describePage(page, state);
    openPicture({
      stickerId,
      imageId: sticker.imageId,
      pixels: { width: sticker.imageWidth, height: sticker.imageHeight },
      caption: sticker.caption,
      where: space ? `${spaceName(space)} · ${where}` : where,
      from,
    });
  };
  const move = (stickerId: string, to: Point) => {
    const sticker = state.stickers.get(stickerId);
    if (!sticker) return;
    if (sticker.occurrence === "") {
      sync.moveSticker(stickerId, to.x, to.y);
      return;
    }
    const dropped = dropOnCalendar(pageId, size, { ...to, ...sizeOfSticker(sticker, pageId) });
    if (!dropped) return;
    if (dropped.date === sticker.occurrence) {
      sync.moveOnDayPage(stickerId, dropped.time);
      return;
    }
    const item = state.items.get(sticker.itemId);
    if (!item || (item.kind !== ItemKind.EVENT && item.date !== sticker.occurrence)) return;
    askedAbout.current = stickerId;
    setAskingMove({ stickerId, at: to, ...dropped });
  };
  const askedSticker = askingMove ? state.stickers.get(askingMove.stickerId) : undefined;
  const askedItem = askedSticker ? state.items.get(askedSticker.itemId) : undefined;
  const answerMove = (moving: boolean) => {
    if (!askingMove) return;
    askedAbout.current = null;
    setAskingMove(null);
    if (moving && askedSticker) {
      const { stickerId, date, time, at } = askingMove;
      sync.moveToDay(stickerId, date, time);
      setLanding({ itemId: askedSticker.itemId, date, time, from: at });
    }
    sync.live.letGo();
  };
  const askedLost = askingMove !== null && askedItem === undefined;
  useEffect(() => {
    if (!askedLost) return;
    askedAbout.current = null;
    setAskingMove(null);
    sync.live.letGo();
  }, [askedLost, sync]);
  useEffect(() => {
    if (landing) setLanding(null);
  }, [landing]);
  const peeled = (sticker: Sticker) => {
    if (sticker.kind === StickerKind.IMAGE) {
      const { imageId, caption, x, y } = sticker;
      sync.takeOffPage(sticker.id);
      offer({
        message: `${caption === "" ? "The picture" : caption} is off this page`,
        undo: () => {
          const { stickers } = sync.getState();
          if (stickersOn(pageId, stickers.values()).some((each) => each.imageId === imageId))
            return;
          sync.stickPictureAgain(pageId, { x, y }, { imageId, caption });
        },
      });
      return;
    }
    const item = state.items.get(sticker.itemId);
    if (!item) return;
    const { itemId, x, y } = sticker;
    sync.takeOffPage(sticker.id);
    offer({
      message: `${titleOf(item)} is off this page`,
      undo: () => {
        const { stickers } = sync.getState();
        if (stickersOn(pageId, stickers.values()).some((each) => each.itemId === itemId)) return;
        sync.stickOnPage(pageId, itemId, { x, y });
      },
    });
  };
  const sprungBack = (sticker: Sticker) => {
    const item = state.items.get(sticker.itemId);
    if (item)
      offer({ message: `${titleOf(item)} is under this note. Take it out from its details.` });
  };
  const tickSticker = (sticker: Sticker, done: boolean) => {
    const item = state.items.get(sticker.itemId);
    const onDay = item?.repeat && sticker.occurrence !== "" ? sticker.occurrence : undefined;
    tick(sticker.itemId, done, done ? undefined : onDay);
  };

  const stickOn = takesReferences && page.kind === "item" ? page.itemId : undefined;
  const corner =
    held && stickOn ? (
      <PaperCorner key={pageId} pageId={pageId} pageWidth={width} taps={taps} />
    ) : null;
  const sheet = (
    <PageSheet
      key={pageId}
      size={size}
      ruling={printed}
      bound={open}
      label={describePage(page, state)}
      onPoint={({ x, y }) => (on ? sync.live.point(x, y) : onPointed?.())}
      onTap={tapPage}
      onDoubleTap={
        rules
          ? (at) => {
              editing.finish();
              blank.stickAt(at);
            }
          : undefined
      }
      layers={layers}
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
      controls={
        corner || blank.list ? (
          <>
            {corner}
            {blank.list}
          </>
        ) : undefined
      }
    >
      {reprint.paper}
      {children}
      <PageText
        groups={text}
        editing={editing}
        onDragging={setMoving}
        levelOf={(groupId) => levelOf(`text ${groupId}`)}
        top={stacking.top}
        bare={typedByTap}
      />
      <PageStickers
        pageId={pageId}
        stickers={stickers}
        items={state.items}
        waiting={waiting}
        isOpened={(sticker) => sticker.id === openedSticker}
        tickedBy={(sticker) => {
          const by = stickerTickedBy(sticker, state.items.get(sticker.itemId), completions);
          return by === null ? null : memberColour(by, state.members);
        }}
        isFixed={(sticker) => {
          if (sticker.kind === StickerKind.IMAGE) return archived;
          const item = state.items.get(sticker.itemId);
          return item !== undefined && archivedSpaceOf(state, item) !== undefined;
        }}
        isPinned={(sticker) => shown.has(sticker.id) && !movesBorrowed}
        page={size}
        placeOf={(sticker) => drawn(sticker).at}
        reachOf={(sticker) => drawn(sticker).reach}
        onSelect={select}
        onMove={move}
        heldOf={(sticker) => (askingMove?.stickerId === sticker.id ? askingMove.at : null)}
        arrivingFrom={(sticker) =>
          landing?.itemId === sticker.itemId && landing.date === sticker.occurrence
            ? landing.from
            : null
        }
        onTick={tickSticker}
        levelOf={(sticker) => levelOf(`sticker ${sticker.id}`)}
        top={stacking.top}
        carried={live.pageId === pageId ? live.carried : undefined}
        onCarry={(stickerId, at) => {
          if (at === null) {
            if (askedAbout.current !== stickerId) sync.live.letGo();
          } else if (on) sync.live.carry(stickerId, at);
        }}
        offPage={
          blanks
            ? (sticker) =>
                sticker.kind === StickerKind.IMAGE
                  ? "peels"
                  : offFreePage(pageId, state.items.get(sticker.itemId))
            : undefined
        }
        onPeeled={peeled}
        onSprungBack={sprungBack}
      />
      {blank.blank}
      <PresenceMarkers markers={markers} level={stacking.top + 1} />
    </PageSheet>
  );

  return (
    <View style={styles.fill}>
      <MovedView motion={blank.slide} look={slidUp} style={styles.fill}>
        {sheet}
      </MovedView>
      {blank.asking}
      {askingMove && askedItem ? (
        <Question
          {...moveToDayQuestion(askedItem, askingMove)}
          keep={{ title: "Put it back", onPress: () => answerMove(false) }}
          go={{ title: "Move it", onPress: () => answerMove(true) }}
        />
      ) : null}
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

const slidUp: MovedLook = { translateY: { at: [0, 1], is: [0, -1] } };

const noBorrowed: readonly BorrowedSticker[] = [];

function useKeptLayers(stacking: Stacking<ThingOnPage>, page: PageSize): DrawnLayer[] {
  const kept = useRef(new Map<number, { drawn: readonly Drawn[]; layer: DrawnLayer }>());
  return useMemo(() => {
    const before = kept.current;
    const now = new Map<number, { drawn: readonly Drawn[]; layer: DrawnLayer }>();
    const layers = stacking.runs.map(({ level, things }) => {
      const drawn = things.flatMap((thing) => (thing.drawn ? [thing.drawn] : []));
      const same = before.get(level);
      const layer =
        same && sameDrawn(same.drawn, drawn)
          ? same.layer
          : {
              level,
              drawn: <StackedDrawing skia={Skia} drawn={drawn} page={page} />,
              live: !holdsInk(drawn),
            };
      now.set(level, { drawn, layer });
      return layer;
    });
    kept.current = now;
    return layers;
  }, [stacking, page]);
}

function withLiveText(
  blocks: ReadonlyMap<string, TextBlock>,
  liveLines: ReadonlyMap<string, LiveLine>,
): ReadonlyMap<string, TextBlock> {
  if (liveLines.size === 0) return blocks;
  let shown: Map<string, TextBlock> | null = null;
  for (const [lineId, { text }] of liveLines) {
    const block = blocks.get(lineId);
    if (!block || block.markdown === text || textBlockProblem(text) !== null) continue;
    shown ??= new Map(blocks);
    shown.set(lineId, { ...block, markdown: text });
  }
  return shown ?? blocks;
}

const noLiveLines: ReadonlyMap<string, LiveLine> = new Map();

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
