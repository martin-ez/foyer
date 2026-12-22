import { defaultPaint, isNewAppAddress, newAppAddress } from "@foyer/shared/documents";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, useColorScheme, View } from "react-native";
import { DesignProvider, stylesFrom, useDesign } from "./design/design";
import { useFontsReady } from "./design/fonts";
import { grain } from "./design/grain";
import { lookOfPage } from "./design/page-look";
import { PaintMixed } from "./design/paint";
import { thisBrowser } from "./frame/browser";
import { Frame } from "./frame/frame";
import { openThings } from "./frame/open-things";
import { Places } from "./frame/places";
import { useStore } from "./frame/store";
import { HouseholdProvider, useSynced } from "./household";
import { library } from "./library";
import { signInWithGoogle, useSession } from "./session";
import { isDark, look } from "./settings/look";
import { SignInPage } from "./sign-in-page";
import type { Sync } from "./sync/sync";
import { useSync } from "./sync/use-sync";

declare global {
  /** What the new app's checks call in development builds, which production builds have none of. */
  var foyerDocuments: { sync: Sync; signOut: () => Promise<void> } | undefined;
}

let places: Places | null = null;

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
      places ??= new Places(thisBrowser, openThings, library.wayTo);
      return (
        <InStep
          key={`${session.member.id} ${round}`}
          member={session.member}
          onEnded={() => check().then(() => setRound((before) => before + 1))}
          signOut={leave}
        >
          <Frame library={library} places={places} />
        </InStep>
      );
  }
}

/** Foyer opens where someone left it, so only a page it never opened has to be asked for again. */
function whereToReturn(): string {
  const { pathname } = window.location;
  return places || !isNewAppAddress(pathname) ? newAppAddress : pathname;
}

function InStep({
  member,
  onEnded,
  signOut,
  children,
}: {
  member: Member;
  onEnded: () => void;
  signOut: () => Promise<void>;
  children: ReactNode;
}) {
  const { sync } = useSync(member.id, onEnded);
  useEffect(() => {
    if (__DEV__) globalThis.foyerDocuments = { sync, signOut };
  }, [sync, signOut]);
  const household = useMemo(() => ({ member, sync, signOut }), [member, sync, signOut]);
  return (
    <HouseholdProvider household={household}>
      <HouseholdsPaint>{children}</HouseholdsPaint>
    </HouseholdProvider>
  );
}

function HouseholdsPaint({ children }: { children: ReactNode }) {
  const paint = useSynced(({ loaded, rows }) =>
    loaded ? (rows.household?.paint ?? defaultPaint) : null,
  );
  return <PaintMixed paint={paint}>{children}</PaintMixed>;
}

function Paper() {
  const styles = useStyles();
  return <View style={[styles.paper, grain]} />;
}

const useStyles = stylesFrom(({ colours }) => ({
  paper: { ...StyleSheet.absoluteFill, backgroundColor: colours.paper },
}));
