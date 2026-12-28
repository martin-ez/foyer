import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import {
  type HostInstance,
  type StyleProp,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { BudgetPanel, onBudget } from "../budget/budget-tools";
import { factsOfKind } from "../budget/kinds";
import { Card } from "../design/card";
import { stylesFrom, useDesign } from "../design/design";
import { useFocusWhile } from "../design/focus";
import { lastKeyboardHeight, useHeightOverKeyboard, useKeyboardHeight } from "../design/keyboard";
import { OnKeyboard, useUntilDown } from "../design/on-keyboard";
import { ScrollView } from "../design/scroll-view";
import { clipped } from "../design/views";
import { fitOf } from "../frame/columns";
import { useCovers } from "../frame/covered";
import { useOpenThing } from "../frame/open-things";
import { OverPage } from "../frame/over-page";
import { useRoomForCards } from "../frame/room-for-cards";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { shortWhenWords } from "../household/date-words";
import { useView } from "../household/household-context";
import { hueOf, hueOfItem, iconOf, itemFacts, spaceName } from "../household/item-facts";
import { useAtDesk } from "./desk";
import type { On, Panel } from "./editor";
import { useEditor } from "./editor-context";
import { typeOf } from "./line-types";
import { LinkList } from "./link-list";
import { DatePanel } from "./panels/date-panel";
import { IconPanel } from "./panels/icon-panel";
import { SpacePanel } from "./panels/space-panel";
import { TypePanel } from "./panels/type-panel";
import { SlashList } from "./slash-list";
import { Toolbar } from "./toolbar";
import { useUndoKey } from "./undo-key";

const keyboardTakes = 600;

/** The toolbar for what someone is writing, over a phone's keyboard, with what it opens in the
 *  keyboard's place. On a wide screen both float at the foot of the column they write in, unless a
 *  keyboard is over that or it's too narrow: `ToolsAcross` has them then. */
export function WritingTools() {
  const editor = useEditor();
  const on = useStore(editor.on);
  useUndoKey();
  useOpenThing("writing", on !== null, () => editor.stop());
  useOpenThing("panel", on?.panel != null, () => editor.closePanel());
  const stands = useToolsStand();
  return stands === "in column" ? (
    <InColumn on={on} />
  ) : (
    <OnKeyboardWhile on={stands === "on phone" ? on : null} />
  );
}

/** The toolbar of a wide screen with a keyboard over it, or with columns too narrow for it, as
 *  `WritingTools` has it on a phone: across the whole screen, over the menu beside the columns too. */
export function ToolsAcross() {
  const on = useStore(useEditor().on);
  const stands = useToolsStand();
  return <OnKeyboardWhile on={stands === "across" ? on : null} />;
}

type Stands = "on phone" | "in column" | "across";

function useToolsStand(): Stands {
  const isWide = fitOf(useWindowDimensions().width) > 1;
  const isAtDesk = useAtDesk();
  const hasKeyboardOver = useKeyboardHeight() > 0;
  const hasRoom = useRoomForCards();
  if (!isWide) return "on phone";
  return isAtDesk && !hasKeyboardOver && hasRoom ? "in column" : "across";
}

function InColumn({ on }: { on: On | null }) {
  const facts = useFactsOf(on);
  if (!on || !facts || facts.isSpace) return null;
  return (
    <OverPage id={on.paper.toolsOver}>
      <AtFoot on={on} facts={facts} />
    </OverPage>
  );
}

function OnKeyboardWhile({ on }: { on: On | null }) {
  const { shown, leaves } = useUntilDown(on);
  const facts = useFactsOf(shown);
  return shown && facts ? <OverKeyboard on={shown} facts={facts} leaves={leaves} /> : null;
}

type Facts = NonNullable<ReturnType<typeof useFactsOf>>;

function OverKeyboard({
  on,
  facts,
  leaves,
}: {
  on: On;
  facts: Facts;
  leaves: (() => void) | null;
}) {
  const editor = useEditor();
  const slash = useStore(editor.slash);
  const linking = useStore(editor.linking);
  const { edges, colours, sizes } = useDesign();
  const styles = useStyles();
  const roomForList =
    useHeightOverKeyboard() - edges.top - sizes.bar - sizes.typedLine - sizes.toolbar;
  const [isSearching, setSearching] = useState(false);
  const height = useHeightUnderToolbar(on.panel) + useRoomToSearch(isSearching);
  const before = useRef(height);
  if (!leaves) before.current = height;
  const under = before.current;
  const isOnKeyboard = useKeyboardHeight() > 0 || leaves !== null;
  const tools = useRef<HostInstance>(null);
  const { panel } = colours.hues[facts.space.hue];
  return (
    <OnKeyboard under={under} leaves={leaves} style={styles.place}>
      <View ref={tools} style={under === 0 && { paddingBottom: edges.bottom, ...styles.paper }}>
        {slash || linking ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={[styles.scrolled, styles.listOver, { maxHeight: roomForList }]}
          >
            {slash ? <SlashList slash={slash} /> : null}
            {linking ? <LinkList linking={linking} /> : null}
          </ScrollView>
        ) : null}
        <Toolbar on={on} facts={facts} />
      </View>
      {leaves ? null : <Covers view={tools} under={under} />}
      <View
        style={{
          height: under,
          backgroundColor: isOnKeyboard && !on.panel ? colours.paper : panel,
        }}
      >
        {on.panel ? (
          <PanelPlace
            key={`${on.id} ${on.panel}`}
            panel={on.panel}
            leaving={leaves !== null}
            style={styles.panel}
          >
            <PanelOf on={on} facts={facts} onSearching={setSearching} />
          </PanelPlace>
        ) : null}
      </View>
    </OnKeyboard>
  );
}

function Covers({ view, under }: { view: RefObject<HostInstance | null>; under: number }) {
  useCovers(view, under);
  return null;
}

function AtFoot({ on, facts }: { on: On; facts: Facts }) {
  const editor = useEditor();
  const slash = useStore(editor.slash);
  const linking = useStore(editor.linking);
  const { beside, colours } = useDesign();
  const styles = useStyles();
  const tools = useRef<HostInstance>(null);
  useCovers(tools, beside.bottom + beside.foot);
  const { panel } = colours.hues[facts.space.hue];
  return (
    <View style={styles.foot}>
      <View ref={tools} style={styles.standing}>
        {slash ? (
          <Card style={[styles.listCard, clipped]}>
            <SlashList slash={slash} />
          </Card>
        ) : null}
        {linking ? (
          <Card style={[styles.listCard, clipped]}>
            <LinkList linking={linking} />
          </Card>
        ) : null}
        {on.panel ? (
          <Card
            style={[
              styles.panelCard,
              on.panel === "icon" && styles.tallCard,
              clipped,
              { backgroundColor: panel },
            ]}
          >
            <PanelPlace key={`${on.id} ${on.panel}`} panel={on.panel} style={styles.panelInCard}>
              <PanelOf on={on} facts={facts} />
            </PanelPlace>
          </Card>
        ) : null}
        <Toolbar on={on} facts={facts} floats />
      </View>
    </View>
  );
}

function PanelOf({
  on,
  facts,
  onSearching = () => {},
}: {
  on: On;
  facts: Facts;
  onSearching?: (isSearching: boolean) => void;
}) {
  const { id, hue } = facts.space;
  switch (on.panel) {
    case "type":
      return <TypePanel on={on} type={facts.type} />;
    case "date":
      return <DatePanel id={on.id} when={facts.when} hue={hue} />;
    case "space":
      return <SpacePanel spaceId={id} />;
    case "icon":
      return (
        <IconPanel
          title={facts.title}
          icon={facts.icon}
          plain={facts.plain}
          hue={hue}
          onSearching={onSearching}
        />
      );
    case null:
      return null;
    default:
      return facts.budget && <BudgetPanel panel={on.panel} facts={facts.budget} />;
  }
}

const names: Record<Panel, string> = {
  type: "Type",
  date: "Date",
  space: "Space",
  icon: "Icon",
  budgetKind: "Kind",
  amount: "Amount",
  often: "How often",
  due: "When it’s due",
  paid: "How it’s paid",
  owed: "What’s owed",
  rate: "What’s owed",
};

function PanelPlace({
  panel,
  leaving = false,
  style,
  children,
}: {
  panel: Panel;
  leaving?: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { edges } = useDesign();
  const styles = useStyles();
  const place = useRef<HostInstance>(null);
  useFocusWhile(place, !leaving);
  return (
    <View
      ref={place}
      role="dialog"
      aria-label={names[panel]}
      tabIndex={-1}
      style={[styles.quiet, style]}
    >
      {panel === "icon" ? (
        children
      ) : (
        <ScrollView
          style={styles.scrolled}
          contentContainerStyle={[styles.inPanel, { paddingBottom: edges.bottom }]}
        >
          {children}
        </ScrollView>
      )}
    </View>
  );
}

function useRoomToSearch(isSearching: boolean): number {
  const { edges, grow, sizes } = useDesign();
  const isAtDesk = useAtDesk();
  const keyboard = useKeyboardHeight();
  const window = useHeightOverKeyboard() + keyboard;
  const panel = useHeightOfPanel();
  if (!isSearching || (isAtDesk && keyboard === 0)) return 0;
  const above = window - panel - edges.top - sizes.bar - sizes.typedLine - sizes.toolbar;
  return Math.max(0, Math.min(grow(260), above));
}

function useHeightOfPanel(): number {
  const { sizes, edges } = useDesign();
  const window = useHeightOverKeyboard() + useKeyboardHeight();
  const room = window - edges.top - sizes.bar - sizes.toolbar;
  return Math.max(0, Math.min(room, Math.max(lastKeyboardHeight(), sizes.panel + edges.bottom)));
}

function useHeightUnderToolbar(panel: Panel | null): number {
  const keyboard = useKeyboardHeight();
  const [kept, setKept] = useState(0);
  const tall = useHeightOfPanel();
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

function useFactsOf(on: On | null) {
  const clock = useClock();
  return useView((view) => {
    if (!on) return null;
    const { id } = on;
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
      hue: kindOf?.hue ?? (item ? hueOfItem(view, item) : hueOf(view, spaceId)),
    };
    const when = item
      ? itemFacts(view, item, { clock, since: Number.POSITIVE_INFINITY }).when
      : null;
    const plainItem = item && { ...item, icon: "" };
    return {
      budget,
      type: typeOf(view, on),
      isItem: item !== undefined,
      isSpace: item?.space !== undefined,
      isPicture: line?.kind === LineKind.PICTURE,
      date: when && shortWhenWords(when, clock),
      when: when && { starts: when.starts, ends: when.ends, timeZone: when.timeZone },
      title: item?.title ?? "",
      icon: item ? iconOf(item) : null,
      plain: plainItem
        ? itemFacts(view, plainItem, { clock, since: 0 }).mark
        : ({ kind: "page" } as const),
      space,
    };
  });
}

const useStyles = stylesFrom(({ beside, colours, grow, lines, radii }) => ({
  place: { position: "absolute", left: 0, right: 0, bottom: 0 },
  paper: { backgroundColor: colours.paper },
  foot: {
    position: "absolute",
    top: beside.edge,
    bottom: beside.foot,
    left: beside.aroundFoot,
    right: beside.aroundFoot,
    justifyContent: "flex-end",
    pointerEvents: "box-none",
  },
  standing: {
    flexShrink: 1,
    minHeight: 0,
    alignItems: "center",
    gap: beside.betweenFoot,
    pointerEvents: "box-none",
  },
  listOver: {
    borderTopWidth: lines.hair,
    borderTopColor: colours.edge,
    backgroundColor: colours.paper,
  },
  listCard: { width: beside.card, maxWidth: "100%", borderRadius: radii.listCard },
  panelCard: { flexShrink: 1, minHeight: 0, width: beside.card, maxWidth: "100%" },
  tallCard: { height: grow(440) },
  quiet: { outlineWidth: 0 },
  panel: { flex: 1 },
  panelInCard: { flexShrink: 1, minHeight: 0 },
  scrolled: { flexGrow: 1, flexShrink: 1 },
  inPanel: { flexGrow: 1, width: "100%", maxWidth: grow(520), alignSelf: "center" },
}));
