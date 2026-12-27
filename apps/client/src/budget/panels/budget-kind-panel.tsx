import { headingToItem, itemToHeading } from "@foyer/shared";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { stylesFrom, useDesign } from "../../design/design";
import { wholeLine } from "../../design/fitting";
import { KindSquare } from "../../design/marks";
import { Radio, RadioGroup } from "../../design/radio";
import { keepsCaret } from "../../design/views";
import { WholeWords } from "../../design/whole-words";
import { Words } from "../../design/words";
import { useClock } from "../../household/clock";
import { useHousehold } from "../../household/household-context";
import { useEditor } from "../../writing/editor-context";
import { budgetOf, rowsOfKind } from "../budget-now";
import { budgetPageId, everyKind } from "../kinds";
import { moveTo } from "../moving";

/** The kinds a budget item can be of, with its own filled, and a heading, which one without an amount
 *  can become: two side by side, or one where that's too narrow for their names. */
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
  const { grow, spacing, text } = useDesign();
  const styles = useStyles();
  const widest = Math.max(...everyKind.map(({ name }) => wholeLine(name, text.choice)));
  const besideName = 2 * spacing.heading + grow(squareSize) + grow(besideSquare);
  const room = { minWidth: widest + besideName };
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
            style={[styles.kind, room, isChosen && styles.chosen]}
          >
            <KindSquare hue={each.hue} size={squareSize} />
            <WholeWords words={each.name} kind="choice" style={styles.name}>
              {(shown) => (
                <Words kind="choice" tone={isChosen ? "onInk" : "ink"}>
                  {shown}
                </Words>
              )}
            </WholeWords>
          </Radio>
        );
      })}
      {mayBeHeading ? (
        <Radio
          {...keepsCaret}
          isPicked={isHeading}
          onPick={isHeading ? () => editor.closePanel() : makeHeading}
          style={[styles.kind, room, isHeading && styles.chosen]}
        >
          <Words kind="smallHeading" tone={isHeading ? "onInk" : "ink"}>
            Heading
          </Words>
        </Radio>
      ) : null}
    </RadioGroup>
  );
}

const squareSize = 15;
const besideSquare = 11;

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
    gap: grow(besideSquare),
    flexBasis: "40%",
    flexGrow: 1,
    maxWidth: "100%",
    height: grow(50),
    paddingHorizontal: spacing.heading,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  name: { flex: 1, minWidth: 0 },
  chosen: { backgroundColor: colours.ink },
}));
