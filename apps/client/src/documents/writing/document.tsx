import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { use, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { whenStill } from "../design/stillness";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { PagePartsContext } from "../frame/parts";
import { useStore } from "../frame/store";
import { useRead, useView } from "../household/household-context";
import type { HouseholdView } from "../household/view";
import { LandingMark } from "../moving/landing-mark";
import { useHolds } from "../moving/use-holds";
import { useFinds, useSorts } from "../moving/use-sorts";
import { CaretInSight } from "./caret-in-sight";
import { useEditor } from "./editor-context";
import { Gliding } from "./gliding";
import { MentionedIn } from "./mentioned-in";
import type { Paper, ShownRow } from "./paper";
import { Row } from "./row";
import { useFieldsAtRest } from "./typing-field";

const atFirst = 40;
const atATime = 120;
const belowNeeded = 20;

/** The rows of a page, which people write in where they are. A long page shows its first rows at
 *  once and the rest once nothing moves. */
export function Document({ paper }: { paper: Paper }) {
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const styles = useStyles();
  useStore(paper.unfolded);
  const last = useRef<PlacedRow[]>([]);
  last.current =
    useView((view) => (view.item(paper.id) ? placed(paper, view) : null)) ?? last.current;
  const rows = last.current;
  const isInbox = useView((view) => view.item(paper.id)?.space?.kind === SpaceKind.INBOX);
  const hasInk = useView((view) => view.hasInk(paper.id));
  const [count, setCount] = useState(atFirst);
  const wanted = useRead(editor.wanted, (caret) => caret?.id ?? null);
  const sorted = useSorts(paper, parts);
  const found = useFinds(paper, parts);
  const needed = [wanted, sorted, found];
  const neededAt = rows.findLastIndex(({ id }) => needed.includes(id));
  const shown = Math.max(count, neededAt < 0 ? 0 : neededAt + 1 + belowNeeded);
  if (shown > count) setCount(shown);
  const isMore = rows.length > shown;
  useEffect(() => {
    if (isMore) return whenStill(() => setCount(shown + atATime));
  }, [isMore, shown]);
  useLayoutEffect(() => {
    editor.shown(paper);
    return () => editor.left(paper);
  }, [editor, paper]);
  const drawn = rows.slice(0, shown);
  const list = useRef<HostInstance>(null);
  useHolds(paper, parts);
  useFieldsAtRest(list);
  return (
    <>
      {hasInk ? (
        <Words kind="text" tone="label" style={styles.words}>
          There’s handwriting here, which this Foyer can’t show yet. It’s kept.
        </Words>
      ) : null}
      <View ref={list} style={styles.rows}>
        <LandingMark paper={paper} parts={parts} />
        <Gliding
          rowIds={drawn.map(({ id }) => id)}
          parts={parts}
          rowBeingTyped={() => editor.on.get()?.id ?? null}
        >
          {drawn.map(({ id, parentId, number }) => (
            <Row
              key={id}
              paper={paper}
              id={id}
              parentId={parentId}
              number={number}
              alone={rows.length === 1}
            />
          ))}
        </Gliding>
      </View>
      <Pressable
        role="button"
        aria-label="Write at the end"
        {...keepsCaret}
        onPress={() => editor.add(paper)}
        style={styles.empty}
      >
        {rows.length > 0 ? null : isInbox ? (
          <EmptyPlace place="inbox" />
        ) : (
          <Words kind="text" tone="faint" style={styles.words}>
            Write anything here
          </Words>
        )}
      </Pressable>
      <MentionedIn paper={paper} />
      <CaretInSight paper={paper} parts={parts} />
    </>
  );
}

type PlacedRow = { id: string; parentId: string; number: number | null };

function placed(paper: Paper, view: HouseholdView): PlacedRow[] {
  const add = (rows: readonly ShownRow[]): PlacedRow[] => {
    let number = 0;
    return rows.flatMap(({ row, parentId, inside }) => {
      const isNumber = row.is === "line" && row.line.kind === LineKind.NUMBER;
      number = isNumber ? number + 1 : 0;
      return [{ id: row.id, parentId, number: isNumber ? number : null }, ...add(inside)];
    });
  };
  return add(paper.rows(view));
}

const useStyles = stylesFrom(({ sizes, spacing }) => ({
  rows: { userSelect: "none", WebkitTouchCallout: "none" } as object,
  words: { paddingVertical: spacing.text, paddingHorizontal: spacing.page },
  empty: { flexGrow: 1, minHeight: sizes.touch, outlineWidth: 0 },
}));
