import { useLayoutEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { Dotted } from "../design/dotted";
import { Picture } from "../design/picture";
import { Words } from "../design/words";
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
    return { id, name, madeBy, changes: view.draft?.changes ?? 0, out: outOf(now) };
  });
  if (!facts) return null;
  const { id, name, madeBy, changes, out } = facts;
  const isNothing = changes === 0;
  const says = [`Draft by ${household.nameOf(madeBy)}`, changesWords(changes)];
  return (
    <View role="region" aria-label={name} style={styles.card}>
      <View style={styles.top}>
        <Picture icon="pencil" size={18} tone="pencil" />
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
  const household = useHousehold();
  const { colours, text, grow } = useDesign();
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (justStarted.get() !== draftId) return;
    justStarted.set(null);
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, [draftId]);
  const keep = () => {
    if (typed !== null) rename(household, typed);
    setTyped(null);
  };
  const { fontFamily, fontSize, fontWeight } = text.draftName;
  return (
    <input
      ref={field}
      aria-label="The draft’s name"
      value={typed ?? name}
      onChange={({ currentTarget }) => setTyped(currentTarget.value)}
      onBlur={keep}
      onKeyDown={({ key, currentTarget }) => {
        if (key === "Enter" || key === "Escape") currentTarget.blur();
      }}
      style={{
        flex: 1,
        minWidth: 0,
        height: grow(32),
        margin: 0,
        padding: 0,
        border: 0,
        background: "transparent",
        color: colours.pencil,
        outlineOffset: 2,
        ...({ fontFamily, fontSize, fontWeight } as object),
      }}
    />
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
  top: { flexDirection: "row", alignItems: "center", gap: spacing.row },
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
