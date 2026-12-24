import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Grain, grain } from "../design/grain";
import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { MovedView } from "../design/moved-view";
import { useTopColour } from "../design/page-look";
import { paces } from "../design/tokens";
import { clipped, inertWhen } from "../design/views";
import { AddButton } from "./add-button";
import { fitOf, wideLayout } from "./columns";
import { covered, coveredWhole } from "./covered";
import { fingerHolds } from "./finger";
import { FrameContext, type FrameParts } from "./frame-context";
import type { Library } from "./library";
import { Menu } from "./menu";
import { MessageView } from "./message-view";
import { messages } from "./messages";
import { openThings, useOpenThing } from "./open-things";
import { OverPageInUse } from "./over-page";
import { PageCards } from "./page-card";
import { Pages, type PagesHandle } from "./pages";
import type { Places } from "./places";
import { QuestionView } from "./question-view";
import { question } from "./questions";
import { Search } from "./search";
import { useStore } from "./store";
import { type Swiped, useSwipes } from "./swipes";
import { lastOf } from "./trail";
import { nameTab, wholePage } from "./whole-page";
import { WideMenu } from "./wide-menu";

/** Everything of Foyer: the page someone is on with the menu under it on a phone, or on a wider
 *  screen, the pages side by side with the menu beside them, and what opens over either. Back,
 *  Escape and a swipe from the left edge of a phone close what's open one thing at a time. */
export function Frame({ library, places }: { library: Library; places: Places }) {
  const { beside, colours, sizes } = useDesign();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const fit = fitOf(width);
  const isWide = fit > 1;
  useLayoutEffect(() => places.fits(fit), [places, fit]);
  const pages = useRef<PagesHandle>(null);
  const [searching, setSearching] = useState(false);
  const searched = useRef({ words: "", at: 0 });
  const menu = useMenu(sizes.menu);
  const { close: closeMenu } = menu;
  useTopColour(isWide || menu.shown ? colours.desk : null);
  useLayoutEffect(() => {
    if (isWide) closeMenu();
  }, [isWide, closeMenu]);
  const { trail } = useStore(places.place);
  const asking = useStore(question) !== null;
  const isCovered = useStore(coveredWhole);
  const { name } = library.factsOf(lastOf(trail).id) ?? { name: "Foyer" };
  useEffect(() => {
    nameTab(name);
  }, [name]);
  useEffect(() => {
    if (places.openedAtNothing) messages.say("There’s nothing at that address");
    const pressed = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const isEscape = event.key === "Escape";
      const searches = asksToSearch(event) && question.get() === null;
      if (!isEscape && !searches) return;
      event.preventDefault();
      if (isEscape) return places.back();
      openThings.closeAll();
      setSearching(true);
    };
    const page = wholePage();
    page?.addEventListener("keydown", pressed);
    return () => page?.removeEventListener("keydown", pressed);
  }, [places]);

  const shared = useMemo(
    (): FrameParts => ({
      library,
      places,
      open: (id, way, row) => places.open(id, way, row),
      prepare: () => {},
      openMenu: menu.open,
      openSearch: () => setSearching(true),
    }),
    [library, places, menu.open],
  );
  const swipes = useSwipes(
    ({ edge, right }): Swiped | null => {
      if (fingerHolds.get() || isWide) return null;
      if (menu.shown) return right ? null : menu.pull();
      if (!edge || !right || searching || asking) return null;
      if (openThings.open.get().length > 0) {
        return { pull: () => {}, letGo: (go) => go && places.back() };
      }
      const back = pages.current?.pullBack();
      if (!back) return menu.pull();
      return { pull: (points) => back.pull(Math.max(0, points) / width), letGo: back.letGo };
    },
    () => (menu.shown || trail.length === 1 ? sizes.menu : width) / 3,
  );
  const aside = useMemo(() => ({ translateX: track(0, sizes.menu) }), [sizes.menu]);
  const [root] = trail;
  const adds = root.id !== "settings";
  const isWriting = useSyncExternalStore(covered.follow, () => covered.get() > 0);
  return (
    <FrameContext value={shared}>
      <View {...swipes} style={[styles.desk, grain, clipped]}>
        <Grain />
        <View {...inertWhen(searching || asking || isCovered)} style={StyleSheet.absoluteFill}>
          {isWide ? (
            <View style={styles.beside}>
              <WideMenu shows={wideLayout(trail, width, beside).menu} />
            </View>
          ) : (
            <Menu open={menu.shown} seen={menu.inSight} onClose={menu.close} />
          )}
          <MovedView
            motion={menu.pageAside}
            look={aside}
            style={[
              styles.aside,
              !isWide && [styles.paper, clipped],
              menu.inSight && !isWide && styles.slid,
            ]}
          >
            <View {...inertWhen(menu.shown)} style={StyleSheet.absoluteFill}>
              <Pages ref={pages}>
                <OverPageInUse>
                  <AddButton
                    shown={adds && !menu.inSight && !isWriting}
                    onPress={() => library.add(places.inUse.get())}
                  />
                </OverPageInUse>
                <library.Tools />
                <PageCards onPages />
              </Pages>
            </View>
            {menu.shown ? (
              <Pressable
                role="button"
                aria-label="Close the menu"
                onPress={menu.close}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
          </MovedView>
          <View style={styles.cards}>
            <library.Across />
            <PageCards onPages={false} />
          </View>
        </View>
        <library.Over />
        {searching ? (
          <Search
            words={Date.now() - searched.current.at < wordsKept ? searched.current.words : ""}
            onWords={(words) => {
              searched.current = { words, at: Date.now() };
            }}
            onClose={() => {
              searched.current.at = Date.now();
              setSearching(false);
            }}
          />
        ) : null}
        <QuestionView />
        <MessageView aboveAdd={adds} />
      </View>
    </FrameContext>
  );
}

const wordsKept = 60_000;

function asksToSearch({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
  return key.toLowerCase() === "k" && (ctrlKey || metaKey) && !altKey && !shiftKey;
}

type MenuState = {
  shown: boolean;
  inSight: boolean;
  pageAside: Motion;
  open: () => void;
  close: () => void;
  pull: () => Swiped;
};

function useMenu(width: number): MenuState {
  const [{ shown, inSight }, setMenu] = useState({ shown: false, inSight: false });
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(0);
  const pageAside = kept.current;
  const open = useCallback(() => {
    setMenu({ shown: true, inSight: true });
    pageAside.to(1, paces.menu);
  }, [pageAside]);
  const close = useCallback(() => {
    setMenu((before) => ({ ...before, shown: false }));
    pageAside.to(0, paces.menu, () => setMenu({ shown: false, inSight: false }));
  }, [pageAside]);
  const pull = () => {
    const from = pageAside.value;
    setMenu((before) => ({ ...before, inSight: true }));
    return {
      pull: (points: number) => pageAside.set(Math.min(1, Math.max(0, from + points / width))),
      letGo: (go: boolean) => (go === shown ? close() : open()),
    };
  };
  useOpenThing("layer", shown, close);
  return { shown, inSight, pageAside, open, close, pull };
}

const useStyles = stylesFrom(({ colours, lines, radii }) => ({
  desk: { flex: 1, backgroundColor: colours.desk },
  beside: { ...StyleSheet.absoluteFill, zIndex: 1, pointerEvents: "box-none" },
  cards: { ...StyleSheet.absoluteFill, zIndex: 2, pointerEvents: "box-none" },
  aside: StyleSheet.absoluteFill,
  paper: { backgroundColor: colours.paper },
  slid: {
    borderRadius: radii.page,
    outlineWidth: lines.hair,
    outlineStyle: "solid",
    outlineColor: colours.edge,
  },
}));
