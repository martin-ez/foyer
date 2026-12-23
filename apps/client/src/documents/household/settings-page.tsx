import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { losingWords } from "../frame/connection";
import { messages } from "../frame/messages";
import { PlacePage } from "../frame/paper-page";
import { ask } from "../frame/questions";
import { madeUpChanges } from "../made-up/made-up-changes";
import { clock } from "./clock";
import { useHousehold } from "./household-context";

/** Settings: a place to fill a household with made-up pages to try, and to sign out. */
export function SettingsPage() {
  const household = useHousehold();
  const { connection } = household;
  const addPages = () => {
    const { inbox } = household.view.get();
    if (!inbox || !connection.online.get()) {
      messages.say("You’re offline. Try again once you’re back");
      return;
    }
    const groups = madeUpChanges(inbox.id, clock.get());
    if (groups.every((changes) => household.make(...changes))) {
      messages.say("The made-up pages are in the menu");
    }
  };
  const signOut = () => {
    const { count } = connection.waiting.get();
    if (count === 0) return household.signOut();
    ask({
      title: "Sign out?",
      words: losingWords(count),
      stay: "Stay signed in",
      go: { title: "Sign out anyway", onPress: () => household.signOut() },
    });
  };
  return (
    <PlacePage seed="me" name="Settings" hue="slate">
      <Thing
        title="Made-up pages"
        says="A few spaces to write in and try things with. Everyone in the household gets them, but for the one that’s only yours."
      >
        <Button title="Add made-up pages" onPress={addPages} />
      </Thing>
      <Thing
        title="Account"
        says="Signing out asks first, when changes on this device would be lost."
      >
        <Button title="Sign out" onPress={signOut} />
      </Thing>
    </PlacePage>
  );
}

function Thing({ title, says, children }: { title: string; says: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.thing}>
      <Words kind="heading" role="heading" aria-level={2}>
        {title}
      </Words>
      <Words kind="facts">{says}</Words>
      <View style={styles.button}>{children}</View>
    </View>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  thing: { paddingTop: spacing.page, paddingHorizontal: spacing.page },
  button: { alignItems: "flex-start", paddingTop: spacing.close },
}));
