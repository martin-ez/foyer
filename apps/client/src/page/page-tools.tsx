import {
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";
import { PictureButton } from "../design/buttons";
import { spacing } from "../design/tokens";
import { PencilMenu } from "../ink/page-pencil";
import { AddText } from "../text/text-bar";
import type { TextEditing } from "../text/text-editing";
import { GuidesMenu } from "./guides-picker";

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

type Holder = { store: PageToolsStore; inTitle: boolean };

const PageToolsContext = createContext<Holder | null>(null);

/** Holds the tools of the page inside it while `held`, for its bar to show with `usePageTools`,
 *  rather than in bars of the page's own above it, or the view's title row while `inTitle`, such
 *  as once the page has spread to the whole width. */
export function PageToolsHolder({
  held,
  inTitle,
  children,
}: {
  held: boolean;
  inTitle: boolean;
  children: ReactNode;
}) {
  const [store] = useState(() => new PageToolsStore());
  const holder = useMemo(() => (held ? { store, inTitle } : null), [held, inTitle, store]);
  return <PageToolsContext value={holder}>{children}</PageToolsContext>;
}

/** Whether a bar around the page shows its tools, so that it draws no bars of its own. */
export function useToolsHeld(): boolean {
  return use(PageToolsContext) !== null;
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

/** A menu among a page's tool pictures. */
export type ToolMenu = "guides" | "pencil";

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

const styles = StyleSheet.create({
  pictures: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
});
