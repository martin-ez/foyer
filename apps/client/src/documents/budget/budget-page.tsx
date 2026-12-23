import { plainText } from "@foyer/shared/documents";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { type ReactNode, use, useLayoutEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { PlacePage } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { CaretInSight } from "../writing/caret-in-sight";
import { useEditor } from "../writing/editor-context";
import { Gliding } from "../writing/gliding";
import { budgetOf, listedOn, sumOfHeading, sumOfKind } from "./budget-now";
import { BudgetPaper } from "./budget-paper";
import { BudgetRow } from "./budget-row";
import { DraftCard } from "./draft-card";
import { DraftsButton } from "./drafts-button";
import { KindHeading } from "./kind-heading";
import { budgetPageId, factsOfKind, type KindFacts } from "./kinds";
import { Money } from "./money";
import { Strip } from "./strip";

/** The Budget's first page: what comes in and where it goes, and under it, everything by kind. */
export function BudgetPage({ budgetId }: { budgetId: string }) {
  const [paper] = useState(() => new BudgetPaper(budgetId, budgetPageId));
  const { today } = useClock();
  const isEmpty = useView((view) => {
    const now = budgetOf(view, today);
    return now?.reading.sections.every(({ rows }) => rows.length === 0) ?? false;
  });
  return (
    <PlacePage seed={budgetPageId} name="Budget" hue="ochre" end={<DraftsButton />}>
      <DraftCard />
      {isEmpty ? <EmptyPlace place="budget" /> : <Strip />}
      <List paper={paper} />
    </PlacePage>
  );
}

/** The page of one kind of the Budget's items, whose list is its chart. */
export function KindPage({ budgetId, kind }: { budgetId: string; kind: KindFacts }) {
  const [paper] = useState(() => new BudgetPaper(budgetId, kind.id));
  const { today } = useClock();
  const sum = useView((view) => {
    const now = budgetOf(view, today);
    return now && sumOfKind(now, kind.kind);
  });
  return (
    <PlacePage seed={kind.id} name={kind.name} hue={kind.hue} wears="dab">
      {sum ? (
        <Sum>
          <Money two={sum} kind="underTitle" after={` a month${sum.share && ` · ${sum.share}`}`} />
        </Sum>
      ) : null}
      <List paper={paper} />
    </PlacePage>
  );
}

/** The page of a heading inside a kind, with what's under it. */
export function HeadingPage({ budgetId, id }: { budgetId: string; id: string }) {
  const [paper] = useState(() => new BudgetPaper(budgetId, id));
  const { today } = useClock();
  const found = useView((view) => {
    const line = view.rows.line.get(id);
    const now = budgetOf(view, today);
    if (!line || !now) return null;
    const { hue } = factsOfKind(line.budgetKind);
    return { name: plainText(line.text) || "Heading", hue, sum: sumOfHeading(now, id) };
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  if (!last.current) return null;
  const { name, hue, sum } = last.current;
  return (
    <PlacePage seed={id} name={name} hue={hue} wears="dab">
      <Sum>
        <Money two={sum} kind="underTitle" after={" a month"} />
      </Sum>
      <List paper={paper} />
    </PlacePage>
  );
}

type Listed = { id: string; kind: BudgetKind | null };

function List({ paper }: { paper: BudgetPaper }) {
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const { today } = useClock();
  const styles = useStyles();
  const isFirstPage = paper.pageId === budgetPageId;
  const rows = useView((view): Listed[] => {
    const now = budgetOf(view, today);
    const sections = now ? listedOn(now, paper.pageId) : [];
    return sections.flatMap(({ kind, rows: own }) => [
      ...(isFirstPage ? [{ id: factsOfKind(kind).id, kind }] : []),
      ...own.map(({ id }) => ({ id, kind: null })),
    ]);
  });
  useLayoutEffect(() => {
    editor.shown(paper);
    return () => editor.left(paper);
  }, [editor, paper]);
  return (
    <>
      <Gliding
        rowIds={rows.map(({ id }) => id)}
        parts={parts}
        rowBeingTyped={() => editor.on.get()?.id ?? null}
      >
        {rows.map(({ id, kind }) =>
          kind === null ? (
            <BudgetRow key={id} paper={paper} id={id} />
          ) : (
            <KindHeading key={id} kind={kind} />
          ),
        )}
      </Gliding>
      {isFirstPage ? null : (
        <Pressable
          role="button"
          aria-label="Add at the end"
          {...keepsCaret}
          onPress={() => editor.add(paper)}
          style={styles.empty}
        >
          {rows.length > 0 ? null : (
            <Words kind="text" tone="label" style={styles.words}>
              Nothing here yet
            </Words>
          )}
        </Pressable>
      )}
      <CaretInSight paper={paper} parts={parts} />
    </>
  );
}

function Sum({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.sum}>{children}</View>;
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  sum: {
    marginTop: grow(-8),
    paddingBottom: spacing.edge,
    paddingHorizontal: spacing.page,
  },
  words: { paddingVertical: spacing.close, paddingHorizontal: spacing.page },
  empty: { flexGrow: 1, minHeight: sizes.touch, outlineWidth: 0 },
}));
