import type { RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, ScrollView, View } from "react-native";
import { BudgetPanel, onBudget } from "../budget/budget-tools";
import { factsOfKind } from "../budget/kinds";
import { stylesFrom, useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import { useCovers } from "../frame/covered";
import { useOpenThing } from "../frame/open-things";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { shortWhenWords } from "../household/date-words";
import { useView } from "../household/household-context";
import { hueOf, iconOf, itemFacts, spaceName } from "../household/item-facts";
import type { On, Panel } from "./editor";
import { useEditor } from "./editor-context";
import { lastKeyboardHeight, useKeyboardHeight } from "./keyboard";
import { LinkList } from "./link-list";
import { ColourPanel } from "./panels/colour-panel";
import { DatePanel } from "./panels/date-panel";
import { IconPanel } from "./panels/icon-panel";
import { KindPanel } from "./panels/kind-panel";
import { SpacePanel } from "./panels/space-panel";
import { WhoPanel } from "./panels/who-panel";
import { SlashList } from "./slash-list";
import { Toolbar } from "./toolbar";
import { useUndoKey } from "./undo-key";

const keyboardTakes = 600;

/** The toolbar for what someone is writing, over the keyboard, and what its tools open, in the
 *  keyboard's place. */
export function WritingTools() {
  const editor = useEditor();
  const on = useStore(editor.on);
  useUndoKey();
  useOpenThing("writing", on !== null, () => editor.stop());
  useOpenThing("panel", on?.panel != null, () => editor.closePanel());
  return on ? <Tools on={on} /> : null;
}

function Tools({ on }: { on: On }) {
  const editor = useEditor();
  const slash = useStore(editor.slash);
  const linking = useStore(editor.linking);
  const { edges, colours } = useDesign();
  const styles = useStyles();
  const facts = useFactsOf(on);
  const under = useHeightUnderToolbar(on.panel);
  const tools = useRef<HostInstance>(null);
  useCovers(tools, under);
  if (!facts) return null;
  const { hue, id } = facts.space;
  return (
    <View style={styles.place}>
      <View ref={tools} style={under === 0 && { paddingBottom: edges.bottom, ...styles.paper }}>
        {slash ? <SlashList slash={slash} /> : null}
        {linking ? <LinkList linking={linking} /> : null}
        <Toolbar on={on} facts={facts} />
      </View>
      <View style={{ height: under, backgroundColor: colours.hues[hue].panel }}>
        {on.panel ? (
          <PanelPlace key={on.panel} panel={on.panel}>
            {facts.budget ? <BudgetPanel panel={on.panel} facts={facts.budget} /> : null}
            {on.panel === "kind" ? <KindPanel kind={facts.kind} /> : null}
            {on.panel === "date" ? (
              <DatePanel when={facts.when} repeat={facts.repeat} hue={hue} />
            ) : null}
            {on.panel === "space" ? <SpacePanel spaceId={facts.space.id} /> : null}
            {on.panel === "colour" ? <ColourPanel spaceId={id} colour={hue} /> : null}
            {on.panel === "who" ? <WhoPanel spaceId={id} /> : null}
            {on.panel === "icon" ? (
              <IconPanel icon={facts.icon} plain={facts.plain} hue={hue} />
            ) : null}
          </PanelPlace>
        ) : null}
      </View>
    </View>
  );
}

const names: Record<Panel, string> = {
  kind: "Kind of line",
  date: "Date",
  space: "Space",
  icon: "Icon",
  colour: "Colour",
  who: "Who sees it",
  budgetKind: "Kind",
  amount: "Amount",
  often: "How often",
  due: "When it’s due",
  paid: "How it’s paid",
  owed: "What’s owed",
  rate: "What’s owed",
};

function PanelPlace({ panel, children }: { panel: Panel; children: ReactNode }) {
  const { edges } = useDesign();
  const styles = useStyles();
  const place = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (place.current) elementOf(place.current).focus({ preventScroll: true });
  }, []);
  return (
    <View ref={place} role="dialog" aria-label={names[panel]} tabIndex={-1} style={styles.panel}>
      <ScrollView contentContainerStyle={[styles.inPanel, { paddingBottom: edges.bottom }]}>
        {children}
      </ScrollView>
    </View>
  );
}

function useHeightUnderToolbar(panel: Panel | null): number {
  const { sizes, edges } = useDesign();
  const keyboard = useKeyboardHeight();
  const [kept, setKept] = useState(0);
  const tall = Math.max(lastKeyboardHeight(), sizes.panel + edges.bottom);
  useEffect(() => {
    if (panel) {
      setKept(lastKeyboardHeight() > 0 ? tall : 0);
      return;
    }
    const gone = setTimeout(() => setKept(0), keyboardTakes);
    return () => clearTimeout(gone);
  }, [panel, tall]);
  useEffect(() => {
    if (keyboard > 0 && !panel) setKept(0);
  }, [keyboard, panel]);
  return panel ? tall : Math.max(keyboard, kept);
}

function useFactsOf(on: On) {
  const { id } = on;
  const clock = useClock();
  return useView((view) => {
    const item = view.item(id);
    const line = view.rows.line.get(id);
    const parent = view.item(item?.id ?? line?.parentId ?? "");
    if (!parent) return null;
    const { spaceId } = parent;
    const budget = onBudget(view, on);
    const kindOf = budget?.kind ?? (parent.budget && factsOfKind(parent.budget.kind));
    const space = {
      id: spaceId,
      name: spaceName(view, spaceId) || "No name",
      hue: kindOf?.hue ?? hueOf(view, spaceId),
    };
    const when = item
      ? itemFacts(view, item, { clock, since: Number.POSITIVE_INFINITY }).when
      : null;
    const plainItem = item && { ...item, icon: "" };
    return {
      budget,
      kind: line ? (line.kind as RowKind) : null,
      isSpace: item?.space !== undefined,
      isShared: item?.space?.shared ?? false,
      isPicture: line?.kind === LineKind.PICTURE,
      task: item?.task ?? false,
      date: when && shortWhenWords(when, clock),
      when: when && { starts: when.starts, ends: when.ends, timeZone: when.timeZone },
      repeat: item?.repeat ?? "",
      icon: item ? iconOf(item) : null,
      plain: plainItem
        ? itemFacts(view, plainItem, { clock, since: 0 }).mark
        : ({ kind: "page" } as const),
      space,
    };
  });
}

const useStyles = stylesFrom(({ colours, grow }) => ({
  place: { position: "absolute", left: 0, right: 0, bottom: 0 },
  paper: { backgroundColor: colours.paper },
  panel: { flex: 1, outlineWidth: 0 },
  inPanel: { width: "100%", maxWidth: grow(520), alignSelf: "center" },
}));
