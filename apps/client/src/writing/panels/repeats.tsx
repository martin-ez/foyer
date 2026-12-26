import {
  dayOf,
  isSameRule,
  type Repeating,
  readyRules,
  repeatingOf,
  repeatOn,
  ruleWords,
} from "@foyer/shared";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable } from "react-native";
import type { Hue } from "../../design/colours";
import { stylesFrom } from "../../design/design";
import { focusOn, hasFocusIn } from "../../design/focus";
import { elementOf } from "../../design/moved-view";
import { Picture } from "../../design/picture";
import { Radio, RadioGroup } from "../../design/radio";
import { keepsCaret, turnsWithSpace } from "../../design/views";
import { WholeWords } from "../../design/whole-words";
import { Words } from "../../design/words";
import { useOpenThing } from "../../frame/open-things";
import { useClock } from "../../household/clock";
import { useView } from "../../household/household-context";
import { endingWords, readyWords, upperFirst } from "../../household/repeat-words";
import { useEditor, useOpenInPanel } from "../editor-context";
import type { ClosesList } from "./answers";
import { CustomRepeat } from "./custom-repeat";
import { MonthInPanel } from "./month-picker";

type Stage = "choices" | "custom" | "lastDate";

/** How the item or the line `id` repeats: a few ready-made choices that follow from its date, and
 *  Custom, where someone puts together their own. It's in `panel`, which has the focus once what had
 *  it goes. */
export function Repeats({
  id,
  hue,
  panel,
  closesList,
}: {
  id: string;
  hue: Hue;
  panel: RefObject<HostInstance | null>;
  closesList: ClosesList;
}) {
  const editor = useEditor();
  const clock = useClock();
  const [stage, setStage] = useOpenInPanel<Stage>("repeats", "choices");
  const hadFocus = useRef(false);
  const goTo = (next: Stage) => {
    hadFocus.current = panel.current !== null && hasFocusIn(elementOf(panel.current));
    setStage(next);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: the focus goes once per stage.
  useLayoutEffect(() => {
    if (hadFocus.current && panel.current) focusOn(elementOf(panel.current));
  }, [stage]);
  const item = useView((view) => view.item(id) ?? null);
  const current = useView((view) => (item ? view.currentOf(item, clock) : null));
  const repeating = item && repeatingOf(item);
  const day = current ? dayOf(current.when.starts) : clock.today;
  const custom = repeating ?? { rule: repeatOn("weekly", day), fromTick: false };
  const pick = (next: Repeating | null) => editor.setRepeat(next);
  useOpenThing("panel", stage !== "choices", () => goTo("choices"));
  useOpenThing("panel", stage === "lastDate", () => goTo("custom"));
  switch (stage) {
    case "choices":
      return (
        <Choices
          repeating={repeating}
          day={day}
          today={clock.today}
          onPick={pick}
          onCustom={() => goTo("custom")}
        />
      );
    case "custom":
      return (
        <CustomRepeat
          item={item}
          repeating={custom}
          day={day}
          closesList={closesList}
          onPick={pick}
          onLastDate={() => goTo("lastDate")}
          onBack={() => goTo("choices")}
        />
      );
    case "lastDate": {
      const until = custom.rule.until ?? null;
      const done = () => goTo("custom");
      return (
        <MonthInPanel
          first={until}
          last={until}
          least={day}
          today={clock.today}
          hue={hue}
          beside={[
            { title: "Last date", isSo: true, onPress: done },
            { title: "Done", isSo: false, onPress: done },
          ]}
          onPick={(picked) => {
            const { count: _, ...rule } = custom.rule;
            pick({ ...custom, rule: { ...rule, until: picked } });
            done();
          }}
        />
      );
    }
  }
}

function Choices({
  repeating,
  day,
  today,
  onPick,
  onCustom,
}: {
  repeating: Repeating | null;
  day: string;
  today: string;
  onPick: (repeating: Repeating | null) => void;
  onCustom: () => void;
}) {
  const styles = useStyles();
  const ready = readyRules(day).map((rule) => ({
    says: readyWords(rule),
    isChosen: !!repeating && !repeating.fromTick && isSameRule(repeating.rule, rule),
    picked: { rule, fromTick: false },
  }));
  const isOwn = repeating !== null && !ready.some(({ isChosen }) => isChosen);
  const own = isOwn ? ruleWords(repeating) + endingWords(repeating.rule, today) : "custom";
  return (
    <RadioGroup name="Repeats" style={styles.choices}>
      {[{ says: "Never", isChosen: !repeating, picked: null }, ...ready].map(
        ({ says, isChosen, picked }) => (
          <Radio
            key={says}
            {...keepsCaret}
            isPicked={isChosen}
            onPick={() => isChosen || onPick(picked)}
            style={[styles.choice, isChosen && styles.chosen]}
          >
            <WholeWords words={says} kind="button">
              {(shown) => (
                <Words kind="button" tone={isChosen ? "onInk" : "ink"}>
                  {shown}
                </Words>
              )}
            </WholeWords>
          </Radio>
        ),
      )}
      <Pressable
        {...(isOwn
          ? { role: "radio", "aria-checked": true, ...turnsWithSpace(onCustom) }
          : { role: "button" })}
        {...keepsCaret}
        onPress={onCustom}
        style={[styles.choice, styles.own, isOwn && styles.chosen]}
      >
        <Words
          kind="button"
          tone={isOwn ? "onInk" : "ink"}
          numberOfLines={1}
          style={styles.ownWords}
        >
          {upperFirst(own)}
        </Words>
        <Picture icon="next" size={16} line="strong" tone={isOwn ? "onInk" : "ink"} />
      </Pressable>
    </RadioGroup>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: grow(7), paddingTop: grow(2) },
  choice: {
    flexBasis: "40%",
    flexGrow: 1,
    minHeight: grow(46),
    justifyContent: "center",
    paddingHorizontal: spacing.edge,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  chosen: { backgroundColor: colours.ink },
  own: {
    flexBasis: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: spacing.beside,
    paddingRight: spacing.mark,
  },
  ownWords: { flex: 1, minWidth: 0 },
}));
