import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { connection, pretendOffline } from "../frame/app-state";
import { messages, named } from "../frame/messages";
import { useStore } from "../frame/store";
import { startsEmpty } from "./household";

/** What the made-up household lets someone try, to see what Foyer says. */
export function TryThings() {
  const online = useStore(connection.online);
  const empty = useStore(startsEmpty);
  const styles = useStyles();
  return (
    <>
      <Words kind="text" tone="ink" style={styles.text}>
        The spaces and what’s in them are made up, to try the look, the menu and the moves. Nothing
        you do there is kept.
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
        title="A household that’s just starting"
        says="Then look at Today, the Inbox and the Budget."
      >
        <Button
          title={empty ? "Bring everything back" : "Start with nothing"}
          onPress={() => startsEmpty.set(!empty)}
        />
      </Thing>
    </>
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
