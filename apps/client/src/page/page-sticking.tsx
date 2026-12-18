import type { EventTime, PageSize } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { spacesWithCalendar } from "../calendar/event-editor";
import { type EventTimeDraft, nextHourDraft, timeFromDraft } from "../calendar/events";
import { useDayCounts } from "../capture/month-picker";
import { EventWhenPanel } from "../capture/when-panel";
import { Button } from "../design/buttons";
import { Motion } from "../design/motion-value";
import { text } from "../design/styles";
import { paces, spacing } from "../design/tokens";
import { Sheet, SheetBody, SheetHeading } from "../shell/sheets";
import { useToday } from "../shell/today";
import { useOfferUndo } from "../shell/undo-message";
import type { HouseholdSync, PickedPicture, SyncState } from "../sync/household-sync";
import { BlankSticker, Sticking, StickList } from "./blank-sticker";
import { pickPicture } from "./pick-picture";
import type { Point } from "./sheet-camera";
import { keepOnPage, stickerSize } from "./sticker-layout";
import {
  type ItemChoice,
  type StickChoice,
  type StickingOn,
  type StickSection,
  stickChoices,
  withImage,
} from "./sticking";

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

/** What a blank sticker on a page offers, and what picking one does. */
export type StickingRules = {
  /** What it offers for its words, first what it makes with `makeFirst`. */
  choices(words: string, makeFirst: boolean): readonly StickSection[];
  /** Sticks what's picked: the item, or a new one with the sticker's words, where the sticker lies,
   *  at `at`, asked for at `tap`, both in the page's points, and a new event at `time` when it was
   *  asked. Says why it can't be made, or null once it's stuck. */
  stick(choice: ItemChoice, at: Point, tap: Point, time?: EventTime): string | null;
  /** Sticks a picture picked on the device where the sticker lies, at `at` in the page's points,
   *  captioned with the sticker's words, where the page takes pictures, as a note's page does. */
  stickPicture?(at: Point, caption: string, picked: PickedPicture): void;
};

/** A blank sticker on a note's page `pageId`, of the item `pageItemId` in the space `spaceId`: it
 *  becomes an item the member sees, stuck where it lies, a new one made in the space with its
 *  words, an event once it's said when it happens, or a picture captioned with its words. */
export function useNoteStickingRules({
  pageId,
  pageItemId,
  spaceId,
  state,
  sync,
}: {
  pageId: string;
  pageItemId: string;
  spaceId: string;
  state: SyncState;
  sync: HouseholdSync;
}): StickingRules {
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
  return useMemo(
    () => ({
      choices: (words, makeFirst) => withImage(stickChoices(words, on, makeFirst)),
      stickPicture: (at, caption, picked) => {
        sync.stickPicture(pageId, at, picked, caption);
      },
      stick: (choice, at, _tap, time) => {
        if (choice.kind === "item") {
          sync.stickOnPage(pageId, choice.item.id, at);
          return null;
        }
        if (choice.makes === "event") {
          if (!time) return "Say when it happens first.";
          sync.stickNew(pageId, at, { kind: "event", spaceId, title: choice.title, time });
          return null;
        }
        const problem = sync.titleProblem(choice.title, kindOf[choice.makes]);
        if (problem) return problem;
        sync.stickNew(pageId, at, { kind: choice.makes, spaceId, title: choice.title });
        return null;
      },
    }),
    [on, pageId, spaceId, sync],
  );
}

/** A blank sticker someone sticks on the page `pageId`, laid out at `level` among what's on it,
 *  which offers and sticks what `rules` say, and makes nothing when dropped. */
export function usePageSticking({
  pageId,
  page,
  level,
  rules,
  sync,
}: {
  pageId: string;
  page: PageSize;
  level: number;
  rules: StickingRules | null;
  sync: HouseholdSync;
}): PageSticking {
  const [sticking, setSticking] = useState<Sticking | null>(null);
  const [askingTime, setAskingTime] = useState<{
    sticking: Sticking;
    choice: ItemChoice;
    title: string;
  } | null>(null);
  const [slide] = useState(() => new Motion(0));
  const offer = useOfferUndo();
  const size = stickerSize(StickerKind.TASK, pageId);
  const choose = rules?.choices ?? noChoices;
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
  const start = (corner: Point, from: StickingFrom = {}, tap?: Point) => {
    if (sticking) sticking.drop(() => letGo(sticking));
    setAskingTime(null);
    const at = keepOnPage(corner, size, page);
    setSticking(new Sticking(at, from.words ?? "", { ...from, tap: tap ?? at }));
  };
  const become = (made: Sticking) => made.become(() => letGo(made));
  const stickPicked = async (made: Sticking, stick: NonNullable<StickingRules["stickPicture"]>) => {
    let picked: PickedPicture | null;
    try {
      picked = await pickPicture();
    } catch {
      offer({ message: "That picture couldn't be opened. Try another." });
      return;
    }
    const { open, words } = made.getState();
    if (!picked || !open) return;
    stick(made.at, words, picked);
    become(made);
  };
  const pick = (choice: StickChoice) => {
    if (!sticking || !rules) return;
    if (choice.kind === "image") {
      if (rules.stickPicture) void stickPicked(sticking, rules.stickPicture);
      return;
    }
    if (choice.kind === "make" && choice.asksTime) {
      setAskingTime({ sticking, choice, title: choice.title });
      return;
    }
    const problem = rules.stick(choice, sticking.at, sticking.tap);
    if (problem) {
      offer({ message: problem });
      return;
    }
    become(sticking);
  };
  return {
    open: sticking !== null,
    stickAt: (tap) => start({ x: tap.x - size.width / 2, y: tap.y - size.height / 2 }, {}, tap),
    stickFrom: (corner, from) => start(corner, from),
    drop,
    blank: sticking ? (
      <BlankSticker
        key={`blank ${pageId}`}
        sticking={sticking}
        choose={choose}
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
          choose={choose}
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
          const { sticking: made, choice } = askingTime;
          const problem = rules?.stick(choice, made.at, made.tap, time) ?? null;
          if (problem) {
            offer({ message: problem });
            return;
          }
          setAskingTime(null);
          become(made);
        }}
        onClose={() => setAskingTime(null)}
      />
    ) : null,
    slide,
  };
}

const noChoices = (): readonly StickSection[] => [];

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
  const today = useToday();
  const counts = useDayCounts();
  const time = timeFromDraft(draft);
  const problem = problemOf(title) ?? ("problem" in time ? time.problem : null);
  return (
    <Sheet label="When it happens" onClose={onClose}>
      <SheetHeading title={`When is “${title.trim()}”?`} onClose={onClose} />
      <SheetBody>
        <EventWhenPanel draft={draft} today={today} counts={counts} lastDay onChange={setDraft} />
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
