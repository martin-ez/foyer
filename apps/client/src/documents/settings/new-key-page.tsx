import { useRef, useState } from "react";
import { type TextInputInstance, View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { ExactWords } from "../design/exact-words";
import { Field } from "../design/field";
import { Words } from "../design/words";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { clock } from "../household/clock";
import { connectedApps } from "./connected-apps-of-household";
import { copy } from "./copy";
import { NewKey } from "./new-key";
import { settingsIds } from "./pages";
import { useClosePage } from "./use-close-page";

/** Makes a key for an agent that can't open a page to be let in: what to call it, and then the key,
 *  which is on this page alone, until someone leaves it. */
export function NewKeyPage() {
  const [key] = useState(
    () => new NewKey((name) => connectedApps.make(name, clock.get().timeZone)),
  );
  const at = useStore(key.at);
  return (
    <PlacePage seed="me_key" name={at.is === "made" ? at.name : "New key"} hue="slate" wears="dab">
      {at.is === "made" ? <Made made={at.key} /> : <Naming newKey={key} problem={at.problem} />}
    </PlacePage>
  );
}

function Naming({ newKey, problem }: { newKey: NewKey; problem: string | null }) {
  const [name, setName] = useState("");
  const field = useRef<TextInputInstance>(null);
  const styles = useStyles();
  const make = () => {
    if (name.trim() === "") field.current?.focus();
    newKey.make(name);
  };
  return (
    <>
      <Words kind="text" style={styles.words}>
        For an agent that can’t open this page, such as one in the cloud.
      </Words>
      <View style={[styles.part, styles.naming]}>
        <Field
          ref={field}
          label="Name"
          value={name}
          onChangeText={setName}
          enterKeyHint="done"
          onSubmitEditing={make}
          problem={problem}
        />
        <Button main wide title="Make the key" onPress={make} />
      </View>
    </>
  );
}

function Made({ made }: { made: string }) {
  const close = useClosePage(settingsIds.newKey);
  const styles = useStyles();
  return (
    <>
      <Words kind="text" style={styles.words}>
        Copy the key now. Foyer won’t show it again.
      </Words>
      <View style={[styles.part, styles.made]}>
        <ExactWords name="Key" words={made} />
        <View style={styles.buttons}>
          <Button main wide title="Copy" onPress={() => copy("key", made)} />
          <Button wide title="Done" onPress={close} />
        </View>
      </View>
      <Words kind="text" style={styles.words}>
        Keep it with the agent’s secrets as FOYER_KEY, never in its messages. Anyone who has it can
        do everything you can in Foyer.
      </Words>
    </>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  part: { maxWidth: grow(520), paddingTop: spacing.close, paddingHorizontal: spacing.page },
  naming: { gap: spacing.card },
  made: { gap: spacing.edge, paddingBottom: spacing.page },
  buttons: { gap: spacing.wideButtons },
}));
