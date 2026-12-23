import type { ReactNode } from "react";
import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { KindSquare } from "../design/marks";
import { BeforeWord, Together, unbroken } from "../design/together";
import { WordButton } from "../design/word-button";
import { Words } from "../design/words";
import type { At, Panel } from "../writing/editor";
import { useEditor } from "../writing/editor-context";
import { Money } from "./money";
import type { DebtSentence, Part, Sentence } from "./sentence";

/** What a budget item is, in one sentence under its title whose underlined parts change it, and for
 *  a Debt, what it owes and when it's paid off. */
export function ItemSentence({ at, sentence }: { at: At; sentence: Sentence }) {
  const editor = useEditor();
  const styles = useStyles();
  const { kind, amount, often, due, paid, monthly, debt } = sentence;
  const open = (panel: Panel) => editor.openFor(at, panel);
  const cost = { words: amount?.now ?? "Add an amount", isNew: amount?.isNew ?? false };
  return (
    <View style={styles.sentence}>
      <Words kind="sentence">
        {amount?.was ? <Money two={{ now: "", was: amount.was }} kind="sentence" /> : null}
        <Changes part={cost} onPress={() => open("amount")} />{" "}
        {often.isFixed ? (
          `${often.words}, `
        ) : (
          <>
            <Changes part={often} after="," onPress={() => open("often")} />{" "}
          </>
        )}
        {due ? (
          <>
            {`${due.after} `}
            <Changes part={due} after="," onPress={() => open("due")} />{" "}
          </>
        ) : null}
        {paid ? (
          <>
            <Changes part={paid} after="," onPress={() => open("paid")} />{" "}
          </>
        ) : null}
        {"in "}
        <Changes
          before={<Square hue={kind.hue} />}
          part={{ words: kind.name, isNew: kind.isNew }}
          onPress={() => open("budgetKind")}
        />
      </Words>
      {monthly ? <Words kind="sentence">{monthly}</Words> : null}
      {debt ? <Owed debt={debt} open={open} /> : null}
    </View>
  );
}

function Owed({
  debt: { owes, rate, statement, ends },
  open,
}: {
  debt: DebtSentence;
  open: (panel: Panel) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.owed}>
      {owes === null ? (
        <Words kind="sentence">
          <WordButton words="Set what’s owed from a statement" onPress={() => open("owed")} />
        </Words>
      ) : (
        <Words kind="sentence">
          {"Owes "}
          <Changes part={owes} onPress={() => open("owed")} />{" "}
          <Changes
            part={{
              words: rate ? `at ${rate.words} a year` : "Add the yearly rate",
              isNew: rate?.isNew ?? false,
            }}
            after=","
            onPress={() => open("rate")}
          />
          {` from the statement of ${statement}`}
        </Words>
      )}
      {ends ? <Words kind="sentence">{ends}</Words> : null}
    </View>
  );
}

function Changes({
  before,
  part: { words, isNew },
  after = "",
  onPress,
}: {
  before?: ReactNode;
  part: Part;
  after?: string;
  onPress: () => void;
}) {
  return (
    <Together>
      {before}
      <WordButton words={unbroken(words)} tone={isNew ? "pencil" : "label"} onPress={onPress} />
      {after}
    </Together>
  );
}

function Square({ hue }: { hue: Sentence["kind"]["hue"] }) {
  const { grow } = useDesign();
  return (
    <BeforeWord room={grow(5)}>
      <KindSquare hue={hue} size={11} />
    </BeforeWord>
  );
}

const useStyles = stylesFrom(({ colours, lines, spacing }) => ({
  sentence: {
    paddingTop: spacing.close,
    paddingBottom: spacing.mark,
    paddingHorizontal: spacing.page,
  },
  owed: {
    marginTop: spacing.beside,
    paddingTop: spacing.beside,
    borderTopWidth: lines.hair,
    borderTopColor: colours.edge,
  },
}));
