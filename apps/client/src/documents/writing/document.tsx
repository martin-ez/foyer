import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { use, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import { stylesFrom } from "../design/design";
import { whenStill } from "../design/stillness";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { PagePartsContext } from "../frame/parts";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useHousehold, useRead, useView } from "../household/household-context";
import type { HouseholdView } from "../household/view";
import { useHolding } from "../moving/holding-context";
import { LitInSight } from "../moving/lit-in-sight";
import { useFinds, useSorts } from "../moving/use-sorts";
import { CaretInSight } from "./caret-in-sight";
import { useEditor } from "./editor-context";
import { MentionedIn } from "./mentioned-in";
import type { Paper, ShownRow } from "./paper";
import { putsAwayDone } from "./putting-away";
import { Row } from "./row";
import { RowList } from "./row-list";

const atFirst = 40;
const atATime = 120;
const belowNeeded = 20;

/** The rows of a page, which people write in where they are. A long page shows its first rows at
 *  once and the rest once nothing moves. */
export function Document({ paper }: { paper: Paper }) {
  const editor = useEditor();
  const household = useHousehold();
  const holding = useHolding();
  const parts = use(PagePartsContext);
  const styles = useStyles();
  useClock();
  useStore(paper.unfolded);
  useStore(paper.putAwayAt);
  const last = useRef<PlacedRow[]>([]);
  last.current =
    useView((view) => (view.item(paper.id) ? placed(paper, view) : null)) ?? last.current;
  const rows = last.current;
  const isInbox = useView((view) => view.item(paper.id)?.space?.kind === SpaceKind.INBOX);
  const isAllDone = useView((view) => rows.length === 0 && view.rowsIn(paper.id).length > 0);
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
  useEffect(
    () => putsAwayDone(paper, household, { editor, holding, parts }),
    [paper, household, editor, holding, parts],
  );
  const drawn = rows.slice(0, shown);
  return (
    <>
      {hasInk ? (
        <Words kind="text" tone="label" style={styles.words}>
          There’s handwriting here, which this Foyer can’t show yet. It’s kept.
        </Words>
      ) : null}
      <RowList paper={paper} parts={parts} rowIds={drawn.map(({ id }) => id)}>
        {drawn.map(({ id, parentId, number, isCleared }) => (
          <Row
            key={id}
            paper={paper}
            id={id}
            parentId={parentId}
            number={number}
            isCleared={isCleared}
            alone={rows.length === 1}
          />
        ))}
      </RowList>
      <Pressable
        role="button"
        aria-label="Write at the end"
        {...keepsCaret}
        onPress={() => editor.add(paper)}
        style={styles.empty}
      >
        {rows.length > 0 ? null : isInbox ? (
          <EmptyPlace place="inbox" />
        ) : isAllDone ? (
          <Words kind="text" tone="label" style={styles.words}>
            All done. This space hides its done tasks.
          </Words>
        ) : (
          <Words kind="text" tone="faint" style={styles.words}>
            Write anything here
          </Words>
        )}
      </Pressable>
      <MentionedIn paper={paper} />
      <CaretInSight paper={paper} parts={parts} />
      <LitInSight id={sorted} parts={parts} />
    </>
  );
}

type PlacedRow = { id: string; parentId: string; number: number | null; isCleared: boolean };

function placed(paper: Paper, view: HouseholdView): PlacedRow[] {
  const add = (rows: readonly ShownRow[]): PlacedRow[] => {
    let number = 0;
    return rows.flatMap(({ row, parentId, inside }) => {
      const isNumber = row.is === "line" && row.line.kind === LineKind.NUMBER;
      number = isNumber ? number + 1 : 0;
      const isCleared =
        paper.hidesDone(view) && !paper.rowsIn(view, row.id).some(({ is }) => is === "item");
      return [
        { id: row.id, parentId, number: isNumber ? number : null, isCleared },
        ...add(inside),
      ];
    });
  };
  return add(paper.rows(view));
}

const useStyles = stylesFrom(({ sizes, spacing }) => ({
  words: { paddingVertical: spacing.text, paddingHorizontal: spacing.page },
  empty: { flexGrow: 1, minHeight: sizes.touch, outlineWidth: 0 },
}));
