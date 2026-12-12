import {
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import { PictureButton } from "../design/buttons";
import { MenuItem, MenuPanel, PictureMenu } from "../design/menu";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { InkBar, PencilMenu, pencilWrites } from "../ink/page-pencil";
import { AddText, offlineText } from "../text/text-bar";
import type { TextEditing } from "../text/text-editing";
import { GuidesMenu, GuidesPicker } from "./guides-picker";

/** What a page puts in the bar above it: its tools, or, while they take the `whole` bar, what
 *  takes its place, such as its text's tools while text is edited. */
export type PageTools = { tools: ReactNode; whole: boolean };

class PageToolsStore {
  #tools: PageTools | null = null;
  #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  snapshot = () => this.#tools;

  set(tools: PageTools | null) {
    this.#tools = tools;
    for (const listener of this.#listeners) listener();
  }
}

type Holder = {
  store: PageToolsStore;
  inTitle: boolean;
  compact: boolean;
  finishesText: boolean;
};

const PageToolsContext = createContext<Holder | null>(null);

/** Holds the tools of the page inside it, for its bar, the view's title row while `inTitle`, or an
 *  item's head to show with `usePageTools`; while `compact`, as on a phone, behind one picture.
 *  With `finishesText`, the bar's own Done finishes the text being edited, so the text's tools have
 *  none. A page outside any holder shows no tools. */
export function PageToolsHolder({
  inTitle,
  compact = false,
  finishesText = false,
  children,
}: {
  inTitle: boolean;
  compact?: boolean;
  finishesText?: boolean;
  children: ReactNode;
}) {
  const [store] = useState(() => new PageToolsStore());
  const holder = useMemo(
    () => ({ store, inTitle, compact, finishesText }),
    [inTitle, compact, finishesText, store],
  );
  return <PageToolsContext value={holder}>{children}</PageToolsContext>;
}

/** Whether something around the page shows its tools. */
export function useToolsHeld(): boolean {
  return use(PageToolsContext) !== null;
}

/** Whether the tools of the page held around this show behind one picture, as on a phone. */
export function useToolsCompact(): boolean {
  return use(PageToolsContext)?.compact ?? false;
}

/** Whether the bar holding the page's tools has a Done of its own that finishes its text. */
export function useBarFinishesText(): boolean {
  return use(PageToolsContext)?.finishesText ?? false;
}

/** Whether the view's title row shows the tools of the page held around it. */
export function useToolsInTitle(): boolean {
  return use(PageToolsContext)?.inTitle ?? false;
}

/** Puts `tools` in the bar holding the page's tools, while this is drawn. */
export function HeldTools({ tools, whole }: PageTools) {
  const store = use(PageToolsContext)?.store;
  useLayoutEffect(() => {
    store?.set({ tools, whole });
  });
  useLayoutEffect(() => () => store?.set(null), [store]);
  return null;
}

/** The tools of the page held around this, for its bar or the view's title row to show. */
export function usePageTools(): PageTools | null {
  const store = use(PageToolsContext)?.store ?? noTools;
  return useSyncExternalStore(store.subscribe, store.snapshot);
}

const noTools = new PageToolsStore();

/** A menu among a page's tool pictures, or the one all its tools are behind. */
export type ToolMenu = "guides" | "pencil" | "all";

/** A page's tools as pictures, in its bar: adding text and on the iPad the Pencil's, where it can
 *  be written on, and sticking something on it and its guides, where it takes them. Its guides and
 *  the Pencil open under their pictures, one at a time: the one `open`, which `onOpen` changes. */
export function PageToolPictures({
  editing,
  guidesOf,
  onStick,
  open,
  onOpen,
}: {
  /** Its text's editing, where it can be written on. */
  editing?: TextEditing;
  /** The page whose guides can be chosen, if they can. */
  guidesOf?: string;
  /** Opens what sticks something on the page, if it takes stickers. */
  onStick?: () => void;
  open: ToolMenu | null;
  onOpen: (menu: ToolMenu | null) => void;
}) {
  const toggle = (menu: ToolMenu) => () => onOpen(open === menu ? null : menu);
  return (
    <View style={styles.pictures}>
      {editing ? <AddText editing={editing} /> : null}
      {onStick ? (
        <PictureButton label="Stick something here" picture="sticker" onPress={onStick} />
      ) : null}
      {guidesOf ? (
        <GuidesMenu pageId={guidesOf} open={open === "guides"} onToggle={toggle("guides")} />
      ) : null}
      {editing ? <PencilMenu open={open === "pencil"} onToggle={toggle("pencil")} /> : null}
    </View>
  );
}

/** A page's tools behind one picture, where there's no room for each, as on a phone: a menu of
 *  adding text, sticking something on the page, its guides and on the iPad the Pencil's tools,
 *  which closes once one is used. With adding text alone, its own picture. */
export function PageToolsMenu({
  editing,
  guidesOf,
  onStick,
  open,
  onOpen,
}: {
  editing?: TextEditing;
  guidesOf?: string;
  onStick?: () => void;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const pencil = editing !== undefined && pencilWrites;
  if (editing && !onStick && !guidesOf && !pencil) return <AddText editing={editing} />;
  const close = () => onOpen(false);
  const named = [
    editing ? "add text" : null,
    onStick ? "stick something here" : null,
    guidesOf ? "guides" : null,
    pencil ? "the Pencil" : null,
  ].filter((name) => name !== null);
  const label = `This page: ${named.slice(0, -1).join(", ")}${named.length > 1 ? " or " : ""}${named.at(-1)}`;
  return (
    <PictureMenu label={label} picture="pen" open={open} onToggle={() => onOpen(!open)}>
      <MenuPanel>
        <View accessibilityRole="menu" style={styles.items}>
          {editing ? (
            editing.editable ? (
              <MenuItem
                title="Add text"
                onPress={() => {
                  close();
                  editing.startPlacing();
                }}
              />
            ) : (
              <Text style={styles.off}>{offlineText}</Text>
            )
          ) : null}
          {onStick ? (
            <MenuItem
              title="Stick something here"
              onPress={() => {
                close();
                onStick();
              }}
            />
          ) : null}
        </View>
        {guidesOf ? (
          <>
            <Text style={text.label}>Guides</Text>
            <GuidesPicker pageId={guidesOf} onChosen={close} />
          </>
        ) : null}
        {pencil ? (
          <>
            <Text style={text.label}>The Pencil</Text>
            <InkBar onChosen={close} />
          </>
        ) : null}
      </MenuPanel>
    </PictureMenu>
  );
}

const styles = StyleSheet.create({
  pictures: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
  items: { marginHorizontal: -spacing.small },
  off: { ...text.message, paddingHorizontal: spacing.small },
});
