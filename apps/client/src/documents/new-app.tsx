import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "./design/button";
import { DesignProvider, stylesFrom, useDesign } from "./design/design";
import { useFontsReady } from "./design/fonts";
import { grain } from "./design/grain";
import { lookOfPage } from "./design/page-look";
import { Words } from "./design/words";
import { thisBrowser } from "./frame/browser";
import { Frame } from "./frame/frame";
import type { Library } from "./frame/library";
import { openThings } from "./frame/open-things";
import { Places } from "./frame/places";
import { household } from "./made-up/household";
import { FoundRow, MadeUpPage } from "./made-up/made-up-page";
import { signInWithGoogle, useSession } from "./session";
import type { Sync } from "./sync/sync";
import { useSync } from "./sync/use-sync";

declare global {
  /** What the new app's checks call in development builds, which production builds have none of. */
  var foyerDocuments: { sync: Sync; signOut: () => Promise<void> } | undefined;
}

const library: Library = { ...household, Page: MadeUpPage, Found: FoundRow };

let places: Places | null = null;

/** The new app: the household's pages for whoever is signed in, or the way to sign in. */
export function NewApp() {
  return (
    <DesignProvider>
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
  const ready = useFontsReady();
  if (!ready || session.status === "checking") return <Paper />;
  switch (session.status) {
    case "unreachable":
      return (
        <Paper>
          <Problem>{session.problem}</Problem>
          <Button title="Try again" main onPress={check} />
        </Paper>
      );
    case "signed-out":
      return (
        <Paper>
          <Words kind="placeTitle" role="heading" aria-level={1}>
            Foyer
          </Words>
          {session.problem ? <Problem>{session.problem}</Problem> : null}
          <Button title="Sign in with Google" main onPress={signInWithGoogle} />
        </Paper>
      );
    case "signed-in":
      places ??= new Places(thisBrowser, openThings, library.wayTo);
      return (
        <InStep
          key={`${session.member.id} ${round}`}
          memberId={session.member.id}
          onEnded={() => check().then(() => setRound((before) => before + 1))}
          signOut={signOut}
        >
          <Frame library={library} places={places} />
        </InStep>
      );
  }
}

function InStep({
  memberId,
  onEnded,
  signOut,
  children,
}: {
  memberId: string;
  onEnded: () => void;
  signOut: () => Promise<void>;
  children: ReactNode;
}) {
  const { sync } = useSync(memberId, onEnded);
  useEffect(() => {
    if (__DEV__) globalThis.foyerDocuments = { sync, signOut };
  }, [sync, signOut]);
  return children;
}

function Paper({ children }: { children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={[styles.paper, grain]}>
      <View style={styles.middle}>{children}</View>
    </View>
  );
}

function Problem({ children }: { children: string }) {
  const styles = useStyles();
  return (
    <Words kind="text" tone="red" role="alert" style={styles.problem}>
      {children}
    </Words>
  );
}

const useStyles = stylesFrom(({ colours, spacing }) => ({
  paper: { ...StyleSheet.absoluteFill, backgroundColor: colours.paper },
  middle: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.heading,
    padding: spacing.page,
  },
  problem: { textAlign: "center" },
}));
