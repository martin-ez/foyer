import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { text, textState } from "../design/styles";
import { sizes, spacing } from "../design/tokens";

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
      <Button title="Try again" look="ink" onPress={onRetry} />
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
      <Button title="Sign in with Google" look="ink" onPress={onSignIn} />
      {onSignInWithoutGoogle ? <SignInWithoutGoogle onSignIn={onSignInWithoutGoogle} /> : null}
    </View>
  );
}

function SignInWithoutGoogle({ onSignIn }: { onSignIn: (email: string) => void }) {
  const [email, setEmail] = useState("you@example.com");
  return (
    <View style={styles.withoutGoogle}>
      <Field
        label="Email"
        labelHidden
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
          <Button title="Sign out anyway" look="ink" onPress={onSignOut} />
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
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.large,
    padding: spacing.extraLarge,
  },
  title: text.title,
  message: text.message,
  problem: { ...text.detail, ...textState.alert, textAlign: "center" },
  withoutGoogle: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  email: { minWidth: 220 },
  signedInAs: { flexDirection: "row", alignItems: "center", gap: spacing.small },
  asking: { gap: spacing.small, maxWidth: sizes.panel },
  line: text.detail,
});
