import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { useState } from "react";
import { Button, StyleSheet, Text, TextInput, View } from "react-native";
import { field, printed } from "../design/styles";
import { colours } from "../design/tokens";

/** Shown while the app checks who is signed in. */
export function CheckingSession() {
  return (
    <View style={styles.screen}>
      <Text style={styles.message}>Checking who's signed in…</Text>
    </View>
  );
}

/** Shown when the app couldn't check who is signed in, with a way to try again. */
export function SessionUnreachable({ problem, onRetry }: { problem: string; onRetry: () => void }) {
  return (
    <View style={styles.screen}>
      <Text style={styles.problem}>{problem}</Text>
      <Button title="Try again" onPress={onRetry} />
    </View>
  );
}

/** Asks the person to sign in, and says why the last attempt didn't work, if it didn't. With
 *  `onSignInWithoutGoogle`, it also offers to sign in as an email typed in, without Google. */
export function SignIn({
  problem,
  onSignIn,
  onSignInWithoutGoogle,
}: {
  problem?: string;
  onSignIn: () => void;
  onSignInWithoutGoogle?: (email: string) => void;
}) {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Foyer</Text>
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
      <Button title="Sign in with Google" onPress={onSignIn} />
      {onSignInWithoutGoogle ? <SignInWithoutGoogle onSignIn={onSignInWithoutGoogle} /> : null}
    </View>
  );
}

function SignInWithoutGoogle({ onSignIn }: { onSignIn: (email: string) => void }) {
  const [email, setEmail] = useState("you@example.com");
  return (
    <View style={styles.withoutGoogle}>
      <TextInput
        accessibilityLabel="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        selectTextOnFocus
        style={styles.email}
      />
      <Button title="Sign in without Google" onPress={() => onSignIn(email.trim())} />
    </View>
  );
}

/** Says who is signed in, with a way to sign out, which first asks whether to lose the `unsaved`
 *  changes the household hasn't saved yet, if any. */
export function SignedInAs({
  member,
  unsaved,
  onSignOut,
}: {
  member: Member;
  unsaved: number;
  onSignOut: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <View style={styles.asking}>
        <Text style={styles.problem}>
          {unsaved === 1
            ? "1 change isn't saved yet. Signing out now loses it."
            : `${unsaved} changes aren't saved yet. Signing out now loses them.`}
        </Text>
        <View style={styles.signedInAs}>
          <Button title="Sign out anyway" onPress={onSignOut} />
          <Button title="Stay signed in" onPress={() => setAsking(false)} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.signedInAs}>
      <Text style={styles.line}>Signed in as {member.name}</Text>
      <Button title="Sign out" onPress={() => (unsaved > 0 ? setAsking(true) : onSignOut())} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  title: { ...printed.medium, fontSize: 36, color: colours.strong },
  message: { ...printed.regular, fontSize: 15, color: colours.label },
  problem: { ...printed.regular, fontSize: 14, color: colours.refused, textAlign: "center" },
  withoutGoogle: { flexDirection: "row", alignItems: "center", gap: 8 },
  email: { ...field, minWidth: 220, borderWidth: 1, borderColor: colours.rule, padding: 8 },
  signedInAs: { flexDirection: "row", alignItems: "center", gap: 8 },
  asking: { gap: 8, maxWidth: 320 },
  line: { ...printed.regular, fontSize: 12, color: colours.label },
});
