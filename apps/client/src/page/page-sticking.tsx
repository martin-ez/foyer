import type { EventTime, PageSize } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { EventTimeFields, spacesWithCalendar } from "../calendar/event-editor";
import { type EventTimeDraft, nextHourDraft, timeFromDraft } from "../calendar/events";
import { Button } from "../design/buttons";
import { Motion } from "../design/motion-value";
import { text } from "../design/styles";
import { paces, spacing } from "../design/tokens";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import { useOfferUndo } from "../shell/undo-message";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { BlankSticker, Sticking, StickList } from "./blank-sticker";
import type { Point } from "./sheet-camera";
import { keepOnPage, stickerSize } from "./sticker-layout";
import type { StickChoice, StickingOn } from "./sticking";

/** What a blank sticker starts from other than a double tap, such as a line typed as a task: its
 *  words, whether what it makes comes first, and how to put back what it was made from. */
export type StickingFrom = {
  words?: string;
  makeFirst?: boolean;
  putBack?: (() => void) | null;
};

/** Sticking something on a page with a blank sticker. */
export type PageSticking = {
  /** Whether a blank sticker is on the page. */
  open: boolean;
  /** Lands a blank sticker centred on `tap`, in the page's points, kept on the page. */
  stickAt(tap: Point): void;
  /** Lands a blank sticker with its top-left corner at `corner`, kept on the page. */
  stickFrom(corner: Point, from: StickingFrom): void;
  /** Drops the blank sticker, making nothing. */
  drop(): void;
  /** The blank sticker, to lay on the page among its stickers. */
  blank: ReactNode;
  /** The list under it, to lay among the page's controls. */
  list: ReactNode;
  /** What asks more over the view, such as a new event's time. */
  asking: ReactNode;
  /** How far the page slides up, in screen points, to show the list over a phone's keyboard. */
  slide: Motion;
};

/** A blank sticker someone sticks on the page `pageId`, of the item `pageItemId` in the space
 *  `spaceId`, laid out at `level` among what's on it. It becomes an item they see, stuck where it
 *  lies, or a new one made in the space with its words, and makes nothing when dropped. */
export function usePageSticking({
  pageId,
  pageItemId,
  spaceId,
  page,
  level,
  state,
  sync,
}: {
  pageId: string;
  pageItemId: string;
  spaceId: string;
  page: PageSize;
  level: number;
  state: SyncState;
  sync: HouseholdSync;
}): PageSticking {
  const [sticking, setSticking] = useState<Sticking | null>(null);
  const [askingTime, setAskingTime] = useState<{ sticking: Sticking; title: string } | null>(null);
  const [slide] = useState(() => new Motion(0));
  const offer = useOfferUndo();
  const size = stickerSize(StickerKind.TASK, pageId);
  const events = spacesWithCalendar(state.spaces).some(({ id }) => id === spaceId);
  const on = useMemo<StickingOn>(
    () => ({
      pageId,
      pageItemId,
      spaceId,
      items: state.items,
      stickers: state.stickers,
      spaces: state.spaces,
      events,
    }),
    [pageId, pageItemId, spaceId, state.items, state.stickers, state.spaces, events],
  );
  const slideBy = useCallback((by: number) => slide.to(by, paces.settle), [slide]);
  const letGo = (gone: Sticking) => {
    setSticking((now) => (now === gone ? null : now));
    slide.to(0, paces.settle);
  };
  const drop = () => {
    if (!sticking) return;
    setAskingTime(null);
    sticking.drop(() => letGo(sticking));
  };
  const start = (corner: Point, from: StickingFrom = {}) => {
    if (sticking) sticking.drop(() => letGo(sticking));
    setAskingTime(null);
    const at = keepOnPage(corner, size, page);
    setSticking(new Sticking(at, from.words ?? "", from));
  };
  const become = (made: Sticking) => made.become(() => letGo(made));
  const pick = (choice: StickChoice) => {
    if (!sticking) return;
    if (choice.kind === "item") {
      sync.stickOnPage(pageId, choice.item.id, sticking.at);
      become(sticking);
      return;
    }
    if (choice.makes === "event") {
      setAskingTime({ sticking, title: choice.title });
      return;
    }
    const problem = sync.titleProblem(choice.title, kindOf[choice.makes]);
    if (problem) {
      offer({ message: problem });
      return;
    }
    sync.stickNew(pageId, sticking.at, { kind: choice.makes, spaceId, title: choice.title });
    become(sticking);
  };
  return {
    open: sticking !== null,
    stickAt: (tap) => start({ x: tap.x - size.width / 2, y: tap.y - size.height / 2 }),
    stickFrom: start,
    drop,
    blank: sticking ? (
      <BlankSticker
        key={`blank ${pageId}`}
        sticking={sticking}
        on={on}
        size={size}
        level={level}
        onPick={pick}
        onDrop={drop}
      />
    ) : null,
    list:
      sticking && !askingTime ? (
        <StickList
          key={`list ${pageId}`}
          sticking={sticking}
          on={on}
          size={size}
          page={page}
          onPick={pick}
          onSlide={slideBy}
        />
      ) : null,
    asking: askingTime ? (
      <NewEventTime
        title={askingTime.title}
        problemOf={(title) => sync.titleProblem(title, ItemKind.EVENT)}
        onMake={(time) => {
          const { sticking: made, title } = askingTime;
          sync.stickNew(pageId, made.at, { kind: "event", spaceId, title, time });
          setAskingTime(null);
          become(made);
        }}
        onClose={() => setAskingTime(null)}
      />
    ) : null,
    slide,
  };
}

const kindOf = { task: ItemKind.TASK, note: ItemKind.NOTE } as const;

function NewEventTime({
  title,
  problemOf,
  onMake,
  onClose,
}: {
  title: string;
  problemOf: (title: string) => string | null;
  onMake: (time: EventTime) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<EventTimeDraft>(() => nextHourDraft());
  const time = timeFromDraft(draft);
  const problem = problemOf(title) ?? ("problem" in time ? time.problem : null);
  return (
    <Sheet label="When it happens" onClose={onClose}>
      <SheetHeading title={`When is “${title.trim()}”?`} onClose={onClose} />
      <SheetBody>
        <EventTimeFields draft={draft} onChange={(changed) => setDraft({ ...draft, ...changed })} />
        {problem ? <Text style={text.detail}>{problem}</Text> : null}
        <View style={styles.row}>
          <Button
            title="Stick it here"
            look="ink"
            disabled={problem !== null}
            onPress={() => {
              if (!("problem" in time)) onMake(time);
            }}
          />
        </View>
      </SheetBody>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.small },
});
