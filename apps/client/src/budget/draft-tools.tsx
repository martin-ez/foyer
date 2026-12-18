import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { BudgetDraft, BudgetVersion } from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { MenuItem, MenuItems, MenuPanel, MenuSection, TitleMenu } from "../design/menu";
import { Picture } from "../design/pictures";
import { useLayout } from "../design/styles";
import { boxShadow, budgetText, colours, depth, lines, spacing, textStyle } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import { Question } from "../shell/question";
import { useToday } from "../shell/today";
import { ColourChoices } from "../spaces/space-tools";
import type { BudgetState, HouseholdSync } from "../sync/household-sync";
import { describeAmount } from "./bills";
import { budgetDocument } from "./budget-document";
import { describeDue } from "./budget-item";
import {
  beforeDraft,
  type DraftedBudget,
  describeChanges,
  earlierPlans,
  layDraft,
  openDrafts,
} from "./drafts";
import { openDraft } from "./open-draft";

type DraftSync = Pick<
  HouseholdSync,
  | "setSpaceColour"
  | "draftNameProblem"
  | "createDraft"
  | "renameDraft"
  | "discardDraft"
  | "applyDraft"
  | "draftFromVersion"
>;

const bar = budgetText.draft.bar;

/** The Budget space's menu at the end of its title row: its colour, then its open drafts, each
 *  opened from here, the one open on the device marked, a new draft to try changes in, named first,
 *  and the earlier plans, each put back by opening a draft of the changes back to it. */
export function BudgetMenu({
  budget,
  drafted,
  members,
  sync,
}: {
  budget: BudgetState;
  drafted: DraftedBudget | null;
  members: readonly Member[];
  sync: DraftSync;
}) {
  const [menu, setMenu] = useState<"closed" | "open" | "naming" | "colouring">("closed");
  const today = useToday();
  const close = () => setMenu("closed");
  const { space } = budget;
  const currency = space.currency;
  const drafts = openDrafts(budget.drafts.values());
  const plans = earlierPlans(budget.versions.values());

  return (
    <TitleMenu
      label="The Budget space: its colour, drafts and earlier plans"
      open={menu !== "closed"}
      onToggle={() => setMenu(menu === "closed" ? "open" : "closed")}
    >
      {menu === "open" ? (
        <MenuItems heading={`${space.name} · for everyone in it`} wide>
          <MenuItem title="Change colour" onPress={() => setMenu("colouring")} />
          <MenuSection heading="Drafts">
            {drafts.map((draft) => (
              <MenuItem
                key={draft.id}
                title={draft.name}
                detail={describeDraft(budget, draft, members, currency)}
                marked={draft.id === drafted?.draft.id ? "open" : undefined}
                onPress={() => {
                  openDraft.set(draft.id);
                  close();
                }}
              />
            ))}
            <MenuItem
              title="+ Try changes"
              detail="a new draft, named"
              onPress={() => setMenu("naming")}
            />
          </MenuSection>
          {plans.length > 0 ? (
            <MenuSection heading="Earlier plans">
              {plans.map((version) => (
                <MenuItem
                  key={version.id}
                  title={beforeDraft(version.draftName)}
                  detail={describePlan(version, members, currency, today)}
                  onPress={() => {
                    openDraft.set(
                      sync.draftFromVersion(version.id, beforeDraft(version.draftName)),
                    );
                    close();
                  }}
                />
              ))}
            </MenuSection>
          ) : null}
        </MenuItems>
      ) : menu === "naming" ? (
        <MenuPanel heading="Try changes">
          <NameDraft
            label="The new draft's name"
            name=""
            save="Start"
            problemWith={(name) => sync.draftNameProblem(name)}
            onName={(name) => openDraft.set(sync.createDraft(name))}
            onDone={close}
          />
        </MenuPanel>
      ) : (
        <MenuPanel heading="Colour">
          <ColourChoices
            spaceName={space.name}
            chosen={space.colour}
            onChoose={(colour) => {
              if (colour !== space.colour) sync.setSpaceColour(space.id, colour);
              close();
            }}
          />
        </MenuPanel>
      )}
    </TitleMenu>
  );
}

/** The bar over the Budget space's list while a draft is open on the device: its name, who started
 *  it, its changes and what goes out by the plan and by it, with Make this the plan, and its menu
 *  to rename it, go back to the plan, open another draft or throw it away. */
export function DraftBar({
  drafted,
  budget,
  planOut,
  draftOut,
  members,
  sync,
}: {
  drafted: DraftedBudget;
  budget: BudgetState;
  planOut: number;
  draftOut: number;
  members: readonly Member[];
  sync: DraftSync;
}) {
  const [menu, setMenu] = useState<"closed" | "open" | "renaming">("closed");
  const [asking, setAsking] = useState<"plan" | "throw" | null>(null);
  const { wide } = useLayout();
  const { draft } = drafted;
  const currency = budget.space.currency;
  const others = openDrafts(budget.drafts.values()).filter(({ id }) => id !== draft.id);
  const close = () => setMenu("closed");
  const changes = drafted.changes;
  const said = [`Draft by ${madeBy(draft, members)}`, describeChanges(changes)].join(" · ");
  const makeIt = (
    <Button
      title="Make this the plan"
      look="ink"
      small
      disabled={changes === 0}
      onPress={() => setAsking("plan")}
    />
  );
  const dropped =
    drafted.dropped === 0
      ? null
      : `${describeChanges(drafted.dropped)} dropped: ${drafted.dropped === 1 ? "its item was" : "their items were"} deleted from the plan`;

  return (
    <View
      role="region"
      aria-label={`Draft: ${draft.name}`}
      style={[styles.bar, wide ? null : styles.narrowBar]}
    >
      <Picture picture="pen" size={bar.pen} colour={budgetText.draft.ink} />
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={1}>
          {draft.name}
        </Text>
        <Text style={styles.said}>
          {`${said} · ${describeAmount(planOut, currency)}`}
          {planOut === draftOut ? null : (
            <Text style={styles.drafted}>{` → ${describeAmount(draftOut, currency)}`}</Text>
          )}
          {" going out a month"}
        </Text>
        {dropped ? <Text style={styles.said}>{dropped}</Text> : null}
        {wide ? null : <View style={styles.under}>{makeIt}</View>}
      </View>
      {wide ? makeIt : null}
      <TitleMenu
        label="This draft: rename it, go back to the plan, open another draft or throw it away"
        open={menu !== "closed"}
        onToggle={() => setMenu(menu === "closed" ? "open" : "closed")}
      >
        {menu === "open" ? (
          <MenuItems heading={draft.name} wide={others.length > 0}>
            <MenuItem title="Rename" onPress={() => setMenu("renaming")} />
            <MenuItem
              title="Back to the plan"
              detail="The draft waits in the Budget's menu"
              onPress={() => {
                openDraft.set(null);
                close();
              }}
            />
            {others.length > 0 ? (
              <MenuSection heading="Other drafts">
                {others.map((other) => (
                  <MenuItem
                    key={other.id}
                    title={other.name}
                    detail={describeDraft(budget, other, members, currency)}
                    onPress={() => {
                      openDraft.set(other.id);
                      close();
                    }}
                  />
                ))}
              </MenuSection>
            ) : null}
            <MenuItem
              title="Throw away"
              onPress={() => {
                close();
                setAsking("throw");
              }}
            />
          </MenuItems>
        ) : (
          <MenuPanel>
            <NameDraft
              label={`New name for ${draft.name}`}
              name={draft.name}
              save="Save"
              problemWith={(name) => sync.draftNameProblem(name)}
              onName={(name) => sync.renameDraft(draft.id, name)}
              onDone={close}
            />
          </MenuPanel>
        )}
      </TitleMenu>
      {asking === "plan" ? (
        <Question
          question={`Change ${changes} ${changes === 1 ? "item" : "items"} in the plan?`}
          detail="Today and the calendar follow."
          keep={{ title: "Keep drafting", onPress: () => setAsking(null) }}
          go={{
            title: "Make it the plan",
            onPress: () => {
              setAsking(null);
              openDraft.set(null);
              sync.applyDraft(draft.id);
            },
          }}
        />
      ) : asking === "throw" ? (
        <Question
          question={`Throw away “${draft.name}”?`}
          detail="Its changes go with it, and the plan stays as it is."
          keep={{ title: "Keep drafting", onPress: () => setAsking(null) }}
          go={{
            title: "Throw it away",
            onPress: () => {
              setAsking(null);
              openDraft.set(null);
              sync.discardDraft(draft.id);
            },
          }}
        />
      ) : null}
    </View>
  );
}

/** A field to name a draft, with `save` and Cancel, and why the household would refuse the name, as
 *  `problemWith` says, before it's saved. `onDone` is called once it's saved or cancelled; a name
 *  that doesn't change isn't sent. */
function NameDraft({
  label,
  name,
  save,
  problemWith,
  onName,
  onDone,
}: {
  label: string;
  name: string;
  save: string;
  problemWith: (name: string) => string | null;
  onName: (name: string) => void;
  onDone: () => void;
}) {
  const [typed, setTyped] = useState(name);
  const problem = typed.trim() === "" ? null : problemWith(typed);
  const blank = typed.trim() === "";
  const done = () => {
    if (problem || blank) return;
    if (typed.trim() !== name) onName(typed);
    onDone();
  };
  return (
    <View style={styles.naming}>
      <Field
        label={label}
        value={typed}
        onChangeText={setTyped}
        onSubmitEditing={done}
        problem={problem}
        autoFocus
      />
      <View style={styles.answers}>
        <Button title={save} look="ink" disabled={problem !== null || blank} onPress={done} />
        <Button title="Cancel" onPress={onDone} />
      </View>
    </View>
  );
}

function madeBy(made: { madeBy: string }, members: readonly Member[]): string {
  return members.find(({ id }) => id === made.madeBy)?.name ?? "someone";
}

function describeDraft(
  budget: BudgetState,
  draft: BudgetDraft,
  members: readonly Member[],
  currency: string,
): string {
  const drafted = layDraft(budget, draft, budget.draftChanges.values());
  const out = budgetDocument(
    drafted.items.values(),
    drafted.listLines.values(),
    takenOutOf(drafted),
  ).out;
  return [
    `by ${madeBy(draft, members)}`,
    describeChanges(drafted.changes),
    `${describeAmount(out, currency)} out`,
  ].join(" · ");
}

function describePlan(
  version: BudgetVersion,
  members: readonly Member[],
  currency: string,
  today: string,
): string {
  const out = version.plan ? budgetDocument(version.plan.items, version.plan.lines).out : 0;
  const made = version.madeAt
    ? describeDue(localToday(new Date(timestampMs(version.madeAt))), today)
    : null;
  return [
    ...(made ? [made] : []),
    `made the plan by ${madeBy(version, members)}`,
    `${describeAmount(out, currency)} out`,
  ].join(" · ");
}

/** The items `drafted` takes out, which it shows but doesn't count. */
export function takenOutOf(drafted: DraftedBudget): ReadonlySet<string> {
  return new Set(
    [...drafted.marks].flatMap(([id, mark]) =>
      mark === "removed" && drafted.items.has(id) ? [id] : [],
    ),
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: bar.gap,
    marginTop: bar.above,
    paddingLeft: bar.paddingLeft,
    paddingRight: bar.paddingRight,
    paddingVertical: bar.paddingVertical,
    backgroundColor: colours.sticker,
    borderRadius: bar.corner,
    borderWidth: lines.hairline,
    borderColor: colours.rule,
    boxShadow: boxShadow(depth.stuck),
    zIndex: 1,
  },
  narrowBar: { alignItems: "flex-start" },
  words: { flex: 1, minWidth: 0, gap: bar.apart },
  under: { flexDirection: "row", paddingTop: bar.gap },
  name: textStyle(bar.name),
  said: { ...textStyle(bar.said), fontVariant: ["tabular-nums"] },
  drafted: { color: budgetText.draft.ink },
  naming: { gap: spacing.small, paddingVertical: spacing.extraSmall },
  answers: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
});
