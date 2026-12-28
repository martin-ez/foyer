import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { StyleSheet, useColorScheme, View } from "react-native";
import { followDraft } from "./budget/drafts";
import { askedToConnect, connectAddress } from "./connect/asked-to-connect";
import { ConnectPage } from "./connect/connect-page";
import { DesignProvider, stylesFrom, useDesign } from "./design/design";
import { useFontsReady } from "./design/fonts";
import { Grain, grain, sharpenGrain } from "./design/grain";
import { lookOfPage } from "./design/page-look";
import { PaintMixed } from "./design/paint";
import { pageAt } from "./frame/address";
import { Frame } from "./frame/frame";
import { openThings } from "./frame/open-things";
import { Places } from "./frame/places";
import { followSight } from "./frame/sight";
import { useStore } from "./frame/store";
import { thisBrowser } from "./frame/this-browser";
import type { Trail } from "./frame/trail";
import { addToInbox } from "./household/adding";
import { bringBack } from "./household/archiving";
import { askedToShare, sharingAddress } from "./household/asked-to-share";
import { followClock } from "./household/follow-clock";
import { followPages } from "./household/follow-pages";
import { Household } from "./household/household";
import { HouseholdContext } from "./household/household-context";
import { useHouseholdsPaint } from "./household/households-paint";
import { besideOf, type HouseholdLibrary, isWhole, libraryOf } from "./household/library";
import { OpenedLately } from "./household/opened-lately";
import { running } from "./household/running";
import { askToShare } from "./household/sharing";
import { Holding } from "./moving/holding";
import { HoldingContext } from "./moving/holding-context";
import { Sorting } from "./moving/sorting";
import { SortingContext } from "./moving/sorting-context";
import { devicePhotos } from "./pictures/device-photos";
import { followPuzzleDays, halfway } from "./puzzle/on-this-device";
import { appHistories, connectedApps } from "./settings/connected-apps-of-household";
import { googleCalendar } from "./settings/google-of-household";
import { isDark, look } from "./settings/look";
import { SignInPage } from "./sign-in-page";
import { signInHere, signInWithoutGoogle } from "./signing-in";
import type { Sync } from "./sync/sync";
import { useSync } from "./sync/use-sync";
import { useSession } from "./use-session";
import { Editor } from "./writing/editor";
import { EditorContext } from "./writing/editor-context";

declare global {
  /** What the app's checks call in development builds, which production builds have none of. */
  var foyerDocuments: { sync: Sync; signOut: () => Promise<void> } | undefined;
}

let places: Places | null = null;
const openedLately = new OpenedLately(thisBrowser.openedLately);
const withoutGoogle = signInWithoutGoogle;
let wayTo: (id: string) => Trail | null = () => null;

/** The app: the household's pages for whoever is signed in, or the way to sign in. At the address
 *  that connects an app, or the one that shares a space, it asks whether to first. */
export function App() {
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
  useEffect(() => sharpenGrain(dark), [dark]);
  return null;
}

function Opened() {
  const { session, check, signIn, signOut } = useSession();
  const [round, setRound] = useState(0);
  const [connecting, setConnecting] = useState(askedToConnect);
  const [sharing, setSharing] = useState(askedToShare);
  const sharingAsked = useCallback(() => setSharing(null), []);
  const leave = useCallback(async () => {
    await signOut();
    openedLately.forget();
    halfway.forget();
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
          reason={
            connecting !== null
              ? "Sign in to connect an app."
              : sharing !== null
                ? "Sign in to share a space."
                : undefined
          }
          goesOn="Sign in with Google"
          onPress={() => {
            const address =
              connecting !== null
                ? connectAddress(connecting)
                : sharing !== null
                  ? sharingAddress(sharing)
                  : whereToReturn();
            return signIn(() => signInHere(address));
          }}
          onWithoutGoogle={withoutGoogle && (() => signIn(withoutGoogle))}
        />
      );
    case "signed-in":
      return connecting !== null ? (
        <ConnectPage asked={connecting} onSignedOut={check} onLeave={() => setConnecting(null)} />
      ) : (
        <InStep
          key={`${session.member.id} ${round}`}
          memberId={session.member.id}
          sharing={sharing}
          onSharingAsked={sharingAsked}
          onEnded={() => check().then(() => setRound((before) => before + 1))}
          signOut={leave}
        />
      );
  }
}

function whereToReturn(): string {
  const reopensWhereItWas = places !== null;
  return reopensWhereItWas ? "/" : thisBrowser.pathname();
}

function InStep({
  memberId,
  sharing,
  onSharingAsked,
  onEnded,
  signOut,
}: {
  memberId: string;
  sharing: string | null;
  onSharingAsked: () => void;
  onEnded: () => void;
  signOut: () => Promise<void>;
}) {
  const [told] = useState<{ household: Household | null }>({ household: null });
  const sync = useSync(memberId, {
    onEnded,
    onRefused: ({ why }) => told.household?.sayRefused(why),
    onPictureRefused: (why) => told.household?.sayRefused(why),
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
  useEffect(
    () => () => {
      googleCalendar.signedOut();
      connectedApps.signedOut();
      appHistories.signedOut();
    },
    [],
  );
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
        <Ready
          household={household}
          sync={sync}
          pages={library}
          sharing={sharing}
          onSharingAsked={onSharingAsked}
        />
      </HouseholdsPaint>
    </HouseholdContext>
  );
}

function HouseholdsPaint({ children }: { children: ReactNode }) {
  return <PaintMixed paint={useHouseholdsPaint()}>{children}</PaintMixed>;
}

function Ready({
  household,
  sync,
  pages,
  sharing,
  onSharingAsked,
}: {
  household: Household;
  sync: Sync;
  pages: HouseholdLibrary;
  sharing: string | null;
  onSharingAsked: () => void;
}) {
  wayTo = pages.wayTo;
  places ??= new Places(thisBrowser, openThings, (id) => wayTo(id), { besideOf, isWhole });
  const at = places;
  const [editor] = useState(() => new Editor(household, sync, at, devicePhotos));
  const [holding] = useState(() => new Holding(editor, household));
  const [sorting] = useState(() => new Sorting(editor, household, at));
  const library = useMemo(
    () => ({
      ...pages,
      add: (id: string) => editor.addTo(id),
      addSpace: () => editor.addSpace(),
      addToInbox: (title: string) => addToInbox(editor, household, title),
      bringBack: (id: string) => bringBack(editor, id),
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
      followPuzzleDays(),
      followSight((inSight) => !inSight && editor.save(), { first: true }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [editor, holding, sorting, household]);
  useEffect(() => {
    if (sharing === null) return;
    askToShare(household, editor, sharing);
    onSharingAsked();
  }, [household, editor, sharing, onSharingAsked]);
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

function Paper() {
  const styles = useStyles();
  return (
    <View style={[styles.paper, grain]}>
      <Grain />
    </View>
  );
}

const useStyles = stylesFrom(({ colours }) => ({
  paper: { ...StyleSheet.absoluteFill, backgroundColor: colours.paper },
}));
