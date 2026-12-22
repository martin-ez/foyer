import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { connection, pretendOffline } from "../frame/app-state";
import { losingWords } from "../frame/connection";
import { messages, named } from "../frame/messages";
import { PlacePage } from "../frame/paper-page";
import { ask } from "../frame/questions";
import { useStore } from "../frame/store";

const signOut = () => messages.say("Signing out isn’t built yet");

/** Settings of the made-up household: a place to see what Foyer says and asks. */
export function TryThings() {
  const online = useStore(connection.online);
  const styles = useStyles();
  return (
    <PlacePage seed="me" name="Settings" hue="slate">
      <Words kind="text" tone="ink" style={styles.text}>
        Every page here is made up, to try the look, the menu and the moves. Nothing you do is kept.
      </Words>
      <Thing title="Offline" says="Tick a few things, then open the sign at the top right.">
        <Button
          title={online ? "Go offline" : "Go back online"}
          onPress={() => pretendOffline(online)}
        />
      </Thing>
      <Thing title="Messages" says="They leave on their own after a moment.">
        <Button
          title="Move something"
          onPress={() =>
            messages.say(`${named("Buy more ribbon")} is in Home`, () =>
              messages.say(`${named("Buy more ribbon")} is back in Christmas`),
            )
          }
        />
      </Thing>
      <Thing
        title="Account"
        says="Signing out asks first, when changes on this device would be lost."
      >
        <Button
          title="Sign out"
          onPress={() => {
            const waiting = connection.waiting.get();
            if (waiting === 0) return signOut();
            ask({
              title: "Sign out?",
              words: losingWords(waiting),
              stay: "Stay signed in",
              go: { title: "Sign out anyway", onPress: signOut },
            });
          }}
        />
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
  text: { paddingVertical: spacing.text, paddingHorizontal: spacing.page },
  thing: { paddingTop: spacing.page, paddingHorizontal: spacing.page },
  button: { alignItems: "flex-start", paddingTop: spacing.close },
}));
