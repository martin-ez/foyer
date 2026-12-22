import { type ReactNode, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colours, radii, sizes, spacing, text } from "./design/tokens";
import { signInWithGoogle, useSession } from "./session";
import type { Sync } from "./sync/sync";
import { useSync } from "./sync/use-sync";

declare global {
  /** What the new app's checks call in development builds, which production builds have none of. */
  var foyerDocuments: { sync: Sync; signOut: () => Promise<void> } | undefined;
}

/** The new app: an empty page for whoever is signed in, or the way to sign in. */
export function NewApp() {
  const { session, check, signOut } = useSession();
  const [round, setRound] = useState(0);
  switch (session.status) {
    case "checking":
      return <Page />;
    case "unreachable":
      return (
        <Page>
          <Text style={styles.problem}>{session.problem}</Text>
          <Button title="Try again" onPress={check} />
        </Page>
      );
    case "signed-out":
      return (
        <Page>
          <Title />
          {session.problem ? <Text style={styles.problem}>{session.problem}</Text> : null}
          <Button title="Sign in with Google" onPress={signInWithGoogle} />
        </Page>
      );
    case "signed-in":
      return (
        <Household
          key={`${session.member.id} ${round}`}
          memberId={session.member.id}
          onEnded={() => check().then(() => setRound((before) => before + 1))}
          signOut={signOut}
        />
      );
  }
}

function Household({
  memberId,
  onEnded,
  signOut,
}: {
  memberId: string;
  onEnded: () => void;
  signOut: () => Promise<void>;
}) {
  const { sync } = useSync(memberId, onEnded);
  useEffect(() => {
    if (__DEV__) globalThis.foyerDocuments = { sync, signOut };
  }, [sync, signOut]);
  return (
    <Page>
      <Title />
      <Text style={text.text}>Nothing here yet.</Text>
    </Page>
  );
}

function Page({ children }: { children?: ReactNode }) {
  return <View style={styles.page}>{children}</View>;
}

function Title() {
  return (
    <Text role="heading" style={text.title}>
      Foyer
    </Text>
  );
}

function Button({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable role="button" onPress={onPress} style={styles.button}>
      <Text style={text.button}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.between,
    padding: spacing.page,
    backgroundColor: colours.paper,
  },
  problem: { ...text.text, color: colours.red, textAlign: "center" },
  button: {
    minHeight: sizes.touch,
    justifyContent: "center",
    paddingHorizontal: spacing.page,
    borderRadius: radii.button,
    backgroundColor: colours.ink,
  },
});
