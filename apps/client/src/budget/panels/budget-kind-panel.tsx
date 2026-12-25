import { headingToItem, itemToHeading } from "@foyer/shared";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { stylesFrom } from "../../design/design";
import { KindSquare } from "../../design/marks";
import { Radio, RadioGroup } from "../../design/radio";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useClock } from "../../household/clock";
import { useHousehold } from "../../household/household-context";
import { useEditor } from "../../writing/editor-context";
import { budgetOf, rowsOfKind } from "../budget-now";
import { budgetPageId, everyKind } from "../kinds";
import { moveTo } from "../moving";

/** The kinds a budget item can be of, with its own filled, and a heading, which one without an amount
 *  can become. */
export function BudgetKindPanel({
  kind,
  isHeading,
  hasAmount,
}: {
  kind: BudgetKind;
  isHeading: boolean;
  hasAmount: boolean;
}) {
  const editor = useEditor();
  const household = useHousehold();
  const { today } = useClock();
  const styles = useStyles();
  const choose = (chosen: BudgetKind) => {
    const on = editor.on.get();
    if (!on) return;
    const showsEveryKind = on.isTitle || on.paper.pageId === budgetPageId;
    if (isHeading) {
      editor.change((view, id) => {
        const [now, heading] = [budgetOf(view, today), view.rows.line.get(id)];
        return now && heading ? headingToItem(heading, rowsOfKind(now, chosen), today) : null;
      });
    } else if (chosen !== kind) moveTo(household, editor, on.id, chosen, showsEveryKind);
    if (showsEveryKind || chosen === kind) editor.closePanel();
    else editor.stop();
  };
  const makeHeading = () => {
    editor.change((view, id) => {
      const [now, item] = [budgetOf(view, today), view.item(id)];
      return now && item ? itemToHeading(item, rowsOfKind(now, kind)) : null;
    });
    editor.closePanel();
  };
  const mayBeHeading = isHeading || (!hasAmount && editor.on.get()?.isTitle === false);
  return (
    <RadioGroup name="Kind" style={styles.kinds}>
      {everyKind.map((each) => {
        const isChosen = !isHeading && each.kind === kind;
        return (
          <Radio
            key={each.id}
            {...keepsCaret}
            isPicked={isChosen}
            onPick={() => choose(each.kind)}
            style={[styles.kind, isChosen && styles.chosen]}
          >
            <KindSquare hue={each.hue} size={15} />
            <Words kind="choice" tone={isChosen ? "onInk" : "ink"}>
              {each.name}
            </Words>
          </Radio>
        );
      })}
      {mayBeHeading ? (
        <Radio
          {...keepsCaret}
          isPicked={isHeading}
          onPick={isHeading ? () => editor.closePanel() : makeHeading}
          style={[styles.kind, isHeading && styles.chosen]}
        >
          <Words kind="smallHeading" tone={isHeading ? "onInk" : "ink"}>
            Heading
          </Words>
        </Radio>
      ) : null}
    </RadioGroup>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  kinds: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: grow(8),
    padding: spacing.edge,
  },
  kind: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(11),
    flexBasis: "40%",
    flexGrow: 1,
    height: grow(50),
    paddingHorizontal: spacing.heading,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
}));
