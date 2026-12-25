import { useLayoutEffect, useRef, useState } from "react";
import { Pressable, TextInput, type TextInputInstance, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { Dotted } from "../design/dotted";
import { typeIn } from "../design/focus";
import { Picture } from "../design/picture";
import { overWords, unseen, wordless } from "../design/views";
import { WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { useKeysIn } from "../frame/page-keys";
import { useClock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { budgetOf, outOf } from "./budget-now";
import { changesWords } from "./budget-words";
import { closeDraft, justStarted, makeThePlan, rename } from "./drafts";
import { Money } from "./money";

/** The card of the draft that's open, over the plan it changes: its name, who made it, how much it
 *  changes, and the ways out of it. */
export function DraftCard() {
  const household = useHousehold();
  const { today } = useClock();
  const styles = useStyles();
  const facts = useView((view) => {
    const now = budgetOf(view, today);
    const draft = view.draft && view.rows.budgetDraft.get(view.draft.id);
    if (!now || !draft) return null;
    const { id, name, madeBy } = draft;
    const { changes = 0, dropped = 0 } = view.draft ?? {};
    return { id, name, madeBy, changes, dropped, out: outOf(now) };
  });
  if (!facts) return null;
  const { id, name, madeBy, changes, dropped, out } = facts;
  const isNothing = changes === 0;
  const says = [`Draft by ${household.nameOf(madeBy)}`, ...changesWords({ changes, dropped })];
  return (
    <View role="region" aria-label={name} style={styles.card}>
      <View style={styles.top}>
        <View style={styles.pencil}>
          <Picture icon="pencil" size={18} tone="pencil" />
        </View>
        <NameField key={id} draftId={id} name={name} />
        <PictureButton
          label="Back to the plan"
          onPress={() => closeDraft(household)}
          style={styles.close}
        >
          <Picture icon="close" size={20} />
        </PictureButton>
      </View>
      <View style={styles.words}>
        <Dotted kind="besideHeading">{says}</Dotted>
        {out.was === null ? null : (
          <Money two={out} kind="besideHeading" after={" a month going out"} />
        )}
      </View>
      <Pressable
        role="button"
        disabled={isNothing}
        onPress={() => makeThePlan(household)}
        style={[styles.make, isNothing && styles.cannot]}
      >
        <Words kind="fieldSet" tone="onInk">
          Make this the plan
        </Words>
      </Pressable>
    </View>
  );
}

function NameField({ draftId, name }: { draftId: string; name: string }) {
  const styles = useStyles();
  const [typed, setTyped] = useState<string | null>(null);
  const [isTyping, setTyping] = useState(false);
  const words = typed ?? name;
  return (
    <View style={styles.name}>
      <WholeWords words={words} kind="draftName" isTyped={isTyping} isSaid>
        {(shown) => <FieldOfName {...{ draftId, words, shown, typed, setTyped, setTyping }} />}
      </WholeWords>
    </View>
  );
}

function FieldOfName({
  draftId,
  words,
  shown,
  typed,
  setTyped,
  setTyping,
}: {
  draftId: string;
  words: string;
  /** The words as they fit, which are drawn in place of the field's own when they're cut short. */
  shown: string;
  typed: string | null;
  setTyped: (words: string | null) => void;
  setTyping: (isTyping: boolean) => void;
}) {
  const household = useHousehold();
  const { text } = useDesign();
  const styles = useStyles();
  const field = useRef<TextInputInstance>(null);
  useLayoutEffect(() => {
    if (justStarted.get() !== draftId) return;
    justStarted.set(null);
    if (field.current) typeIn(field.current);
  }, [draftId]);
  const keep = () => {
    if (typed !== null) rename(household, typed);
    setTyped(null);
    setTyping(false);
  };
  const keys = useKeysIn(field, ({ key, isComposing }) => {
    const isDone = key === "Escape" || (key === "Enter" && !isComposing);
    if (isDone) field.current?.blur();
    return isDone;
  });
  const isCut = shown !== words;
  return (
    <>
      <Words kind="draftName" aria-hidden style={!isCut && unseen}>
        {shown || " "}
      </Words>
      <TextInput
        ref={field}
        aria-label="The draft’s name"
        multiline
        scrollEnabled={false}
        enterKeyHint="done"
        submitBehavior="blurAndSubmit"
        value={words}
        onChangeText={(now) => setTyped(now.replace(/[\r\n]+/g, " "))}
        onFocus={() => setTyping(true)}
        onBlur={keep}
        {...keys}
        style={[text.draftName, overWords(), styles.field, isCut && wordless]}
      />
    </>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  card: {
    marginHorizontal: spacing.page,
    marginBottom: spacing.card,
    paddingTop: spacing.mark,
    paddingBottom: spacing.edge,
    paddingLeft: spacing.heading,
    paddingRight: spacing.close,
    borderWidth: lines.hair,
    borderColor: colours.pencilEdge,
    borderRadius: radii.list,
    backgroundColor: colours.card,
  },
  top: { flexDirection: "row", gap: spacing.row },
  pencil: { height: grow(32), justifyContent: "center" },
  name: { flex: 1, minWidth: 0, marginVertical: grow(4) },
  field: { overflow: "hidden", outlineOffset: 2 },
  close: { marginVertical: -spacing.close },
  words: { paddingBottom: spacing.mark, paddingRight: spacing.beside },
  make: {
    alignSelf: "flex-start",
    height: sizes.touch,
    justifyContent: "center",
    paddingHorizontal: spacing.page,
    borderRadius: grow(22),
    backgroundColor: colours.ink,
  },
  cannot: { opacity: 0.35 },
}));
