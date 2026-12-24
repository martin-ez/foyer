import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { ExactWords } from "../design/exact-words";
import { Words } from "../design/words";
import { messages } from "../frame/messages";
import { PlacePage } from "../frame/paper-page";
import { ask } from "../frame/questions";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { copyWords } from "./copying";
import { Problem } from "./google-calendar-part";
import { keyWords, ShortcutKey } from "./shortcut-key";
import { shortcutAddress, shortcutKeyCalls } from "./shortcut-of-household";

/** What an iPhone's Shortcut needs to add tasks to someone's Inbox: the address it sends them to,
 *  and a key of theirs, which they make, replace or remove here. */
export function ShortcutPage() {
  const [key] = useState(() => new ShortcutKey(shortcutKeyCalls));
  const problem = useStore(key.problem);
  const styles = useStyles();
  useEffect(() => {
    key.read();
  }, [key]);
  return (
    <PlacePage seed="me_shortcut" name="Shortcut" hue="slate" wears="dab">
      <Words kind="text" style={styles.words}>
        A Shortcut on your iPhone can add tasks to your Inbox, without opening Foyer. It sends them
        to this address:
      </Words>
      <View style={styles.part}>
        <ExactWords name="Address" words={shortcutAddress} />
        <View style={styles.buttons}>
          <Button title="Copy address" onPress={() => copy("address", shortcutAddress)} />
        </View>
      </View>
      <KeyPart shortcutKey={key} />
      {problem ? <Problem words={problem} /> : null}
    </PlacePage>
  );
}

function KeyPart({ shortcutKey }: { shortcutKey: ShortcutKey }) {
  const known = useStore(shortcutKey.known);
  const { today } = useClock();
  const styles = useStyles();
  switch (known.is) {
    case "reading":
      return (
        <Words kind="text" tone="label" style={styles.words}>
          Reading…
        </Words>
      );
    case "unread":
      return (
        <Problem
          words="Foyer couldn’t read your key"
          offers={{ title: "Try again", onPress: () => shortcutKey.read() }}
        />
      );
    case "none":
      return (
        <>
          <Words kind="text" style={styles.words}>
            It also needs a key, which can only add tasks to your Inbox.
          </Words>
          <View style={[styles.part, styles.buttons]}>
            <Button title="Make a key" onPress={() => shortcutKey.make()} />
          </View>
        </>
      );
    case "new":
      return (
        <>
          <Words kind="text" style={styles.words}>
            Copy its key now. Foyer won’t show it again.
          </Words>
          <View style={styles.part}>
            <ExactWords name="Key" words={known.key} />
            <View style={styles.buttons}>
              <Button main title="Copy key" onPress={() => copy("key", known.key)} />
              <Button title="Done" onPress={() => shortcutKey.done()} />
            </View>
          </View>
          <Words kind="text" style={styles.words}>
            Keep it only in your Shortcut. Anyone who has it can add tasks to your Inbox.
          </Words>
        </>
      );
    case "made":
      return (
        <>
          <Words kind="text" style={styles.words}>
            {keyWords(known, today)}
          </Words>
          <View style={[styles.part, styles.buttons]}>
            <Button title="Replace key" onPress={() => askToReplace(shortcutKey)} />
            <Button title="Remove key" onPress={() => askToRemove(shortcutKey)} />
          </View>
        </>
      );
  }
}

function askToReplace(key: ShortcutKey) {
  ask({
    title: "Replace the key?",
    words: "Your Shortcut stops working until you put the new key in it.",
    stay: "Keep it",
    go: { title: "Replace it", onPress: () => key.make() },
  });
}

function askToRemove(key: ShortcutKey) {
  ask({
    title: "Remove the key?",
    words: "Your Shortcut stops working, and this key can’t come back.",
    stay: "Keep it",
    go: { title: "Remove it", onPress: () => key.remove() },
  });
}

async function copy(what: string, words: string) {
  try {
    if (await copyWords(words)) messages.say(`The ${what} is copied`);
  } catch {
    messages.say(`Copying didn’t work. Select the ${what} and copy it yourself`);
  }
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  part: {
    gap: spacing.edge,
    maxWidth: grow(520),
    paddingHorizontal: spacing.page,
    paddingBottom: spacing.page,
  },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.beside },
}));
