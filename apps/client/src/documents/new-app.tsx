import { defaultPaint } from "@foyer/shared/documents";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { StyleSheet, useColorScheme, View } from "react-native";
import { followDraft } from "./budget/drafts";
import { DesignProvider, stylesFrom, useDesign } from "./design/design";
import { useFontsReady } from "./design/fonts";
import { grain } from "./design/grain";
import { lookOfPage } from "./design/page-look";
import { PaintMixed } from "./design/paint";
import { homeAt, pageAt } from "./frame/address";
import { Frame } from "./frame/frame";
import { messages } from "./frame/messages";
import { openThings } from "./frame/open-things";
import { Places } from "./frame/places";
import { useStore } from "./frame/store";
import { thisBrowser } from "./frame/this-browser";
import type { Trail } from "./frame/trail";
import { addToInbox } from "./household/adding";
import { followClock } from "./household/follow-clock";
import { followPages } from "./household/follow-pages";
import { Household } from "./household/household";
import { HouseholdContext, useView } from "./household/household-context";
import { besideOf, type HouseholdLibrary, libraryOf } from "./household/library";
import { OpenedLately } from "./household/opened-lately";
import { running } from "./household/running";
import { Holding } from "./moving/holding";
import { HoldingContext } from "./moving/holding-context";
import { Sorting } from "./moving/sorting";
import { SortingContext } from "./moving/sorting-context";
import { browserPhotos } from "./pictures/browser-photos";
import { signInWithGoogle, useSession } from "./session";
import { googleCalendar } from "./settings/google-of-household";
import { isDark, look } from "./settings/look";
import { SignInPage } from "./sign-in-page";
import type { Sync } from "./sync/sync";
import { useSync } from "./sync/use-sync";
import { Editor } from "./writing/editor";
import { EditorContext } from "./writing/editor-context";

declare global {
  /** What the new app's checks call in development builds, which production builds have none of. */
  var foyerDocuments: { sync: Sync; signOut: () => Promise<void> } | undefined;
}

let places: Places | null = null;
const openedLately = new OpenedLately(thisBrowser.openedLately);
let wayTo: (id: string) => Trail | null = () => null;

/** The new app: the household's pages for whoever is signed in, or the way to sign in. */
export function NewApp() {
  const dark = isDark(useStore(look), useColorScheme() === "dark");
  return (
    <DesignProvider dark={dark}>
      <LookOfBrowsersPage />
      <Opened />
    </DesignProvider>
  );
}

function LookOfBrowsersPage() {
  const { colours, dark, lines } = useDesign();
  useEffect(() => lookOfPage({ colours, dark, lines }), [colours, dark, lines]);
  return null;
}

function Opened() {
  const { session, check, signOut } = useSession();
  const [round, setRound] = useState(0);
  const leave = useCallback(async () => {
    await signOut();
    openedLately.forget();
    places?.goTo([{ id: "today", way: "place" }]);
  }, [signOut]);
  const ready = useFontsReady();
  if (!ready || session.status === "checking") return <Paper />;
  switch (session.status) {
    case "unreachable":
      return (
        <SignInPage
          problem="Foyer can’t be reached. Check your connection and try again."
          goesOn="Try again"
          onPress={check}
        />
      );
    case "signed-out":
      return (
        <SignInPage
          problem={session.problem}
          goesOn="Sign in with Google"
          onPress={() => signInWithGoogle(whereToReturn())}
        />
      );
    case "signed-in":
      return (
        <InStep
          key={`${session.member.id} ${round}`}
          memberId={session.member.id}
          onEnded={() => check().then(() => setRound((before) => before + 1))}
          signOut={leave}
        />
      );
  }
}

function whereToReturn(): string {
  const pathname = thisBrowser.pathname();
  const reopensWhereItWas = places !== null;
  return reopensWhereItWas ? homeAt(pathname) : pathname;
}

function InStep({
  memberId,
  onEnded,
  signOut,
}: {
  memberId: string;
  onEnded: () => void;
  signOut: () => Promise<void>;
}) {
  const [told] = useState<{ household: Household | null }>({ household: null });
  const sync = useSync(memberId, {
    onEnded,
    onRefused: (refused) => told.household?.sayRefused(refused),
    onPictureRefused: (why) => messages.say(why),
    onGone: (...gone) => told.household?.noteGone(...gone),
  });
  const [household] = useState(() => new Household(sync, signOut));
  told.household = household;
  useLayoutEffect(() => household.follow(), [household]);
  useLayoutEffect(followClock, []);
  useEffect(() => {
    running.set(household);
    return () => running.set(null);
  }, [household]);
  useEffect(() => () => googleCalendar.signedOut(), []);
  useEffect(() => {
    if (__DEV__) globalThis.foyerDocuments = { sync, signOut };
  }, [sync, signOut]);
  const library = useMemo(() => libraryOf(household, openedLately), [household]);
  const isReady = useStore(household.ready);
  const isComplete = useStore(household.complete);
  const asked = places ? null : pageAt(thisBrowser.pathname());
  const waits = !isReady || (!isComplete && asked !== null && library.wayTo(asked) === null);
  if (waits) return <Paper />;
  return (
    <HouseholdContext value={household}>
      <HouseholdsPaint>
        <Ready household={household} sync={sync} pages={library} />
      </HouseholdsPaint>
    </HouseholdContext>
  );
}

function HouseholdsPaint({ children }: { children: ReactNode }) {
  const paint = useView(({ rows }) => rows.household?.paint) ?? defaultPaint;
  return <PaintMixed paint={paint}>{children}</PaintMixed>;
}

function Ready({
  household,
  sync,
  pages,
}: {
  household: Household;
  sync: Sync;
  pages: HouseholdLibrary;
}) {
  wayTo = pages.wayTo;
  places ??= new Places(thisBrowser, openThings, (id) => wayTo(id), besideOf);
  const at = places;
  const [editor] = useState(() => new Editor(household, sync, at, browserPhotos));
  const [holding] = useState(() => new Holding(editor, household));
  const [sorting] = useState(() => new Sorting(editor, household, at));
  const library = useMemo(
    () => ({
      ...pages,
      add: (id: string) => editor.addTo(id),
      addSpace: () => editor.addSpace(),
      addToInbox: (title: string) => addToInbox(editor, household, title),
    }),
    [pages, editor, household],
  );
  useLayoutEffect(() => {
    const stops = [
      editor.follow(),
      editor.pictures.follow(),
      holding.follow(),
      sorting.follow(),
      followPages(household, at, openedLately),
      followDraft(household, at),
      whenHidden(() => editor.save()),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [editor, holding, sorting, household]);
  return (
    <EditorContext value={editor}>
      <HoldingContext value={holding}>
        <SortingContext value={sorting}>
          <Frame library={library} places={at} />
        </SortingContext>
      </HoldingContext>
    </EditorContext>
  );
}

function whenHidden(save: () => void): () => void {
  const look = () => {
    if (document.visibilityState === "hidden") save();
  };
  document.addEventListener("visibilitychange", look, { capture: true });
  return () => document.removeEventListener("visibilitychange", look, { capture: true });
}

function Paper() {
  const styles = useStyles();
  return <View style={[styles.paper, grain]} />;
}

const useStyles = stylesFrom(({ colours }) => ({
  paper: { ...StyleSheet.absoluteFill, backgroundColor: colours.paper },
}));
