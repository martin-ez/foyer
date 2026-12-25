import { useEffect } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { ExactWords } from "../design/exact-words";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { PageRow } from "../frame/page-row";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { rowWords } from "./connected-apps";
import {
  connectCommand,
  connectedApps,
  connectorAddress,
  installCommand,
} from "./connected-apps-of-household";
import { Problem } from "./google-calendar-part";
import { connectionPageId, settingsIds } from "./pages";

/** The agents and scripts that use Foyer as whoever is signed in, each with a page of its own, and
 *  how to connect another: Claude with an address, a computer with a command, or anything else with
 *  a key. */
export function ConnectedAppsPage() {
  const { apps, failed } = useStore(connectedApps.known);
  const { open } = useFrame();
  const styles = useStyles();
  useEffect(() => {
    connectedApps.read();
  }, []);
  const now = Date.now();
  return (
    <PlacePage seed="me_apps" name="Connected apps" hue="slate" wears="dab">
      <Words kind="text" style={styles.words}>
        Agents and scripts that use Foyer as you. Only you see them.
      </Words>
      {apps?.map((app) => (
        <PageRow
          key={app.id}
          id={connectionPageId(app.id)}
          name={app.name}
          under={rowWords(app, now)}
        />
      ))}
      {apps === null && failed ? (
        <Problem
          words="Foyer couldn’t read them"
          offers={{ title: "Try again", onPress: () => connectedApps.read() }}
        />
      ) : null}
      <View style={styles.ways}>
        <View style={styles.way}>
          <Words kind="text">
            To ask Claude about your household on the web or a phone, add this address to its
            connectors:
          </Words>
          <ExactWords line name="Address for Claude’s connectors" words={connectorAddress} />
        </View>
        <View style={styles.way}>
          <Words kind="text">To connect a computer, run this on it:</Words>
          <ExactWords line name="Command that connects it" words={connectCommand} />
        </View>
        <View style={styles.way}>
          <Words kind="text">If it doesn’t know that command yet, run this first:</Words>
          <ExactWords line name="Command that installs Foyer’s" words={installCommand} />
        </View>
        <View style={styles.way}>
          <Words kind="text">For an agent in the cloud, make a key.</Words>
          <Button title="Make a key" onPress={() => open(settingsIds.newKey, "row")} />
        </View>
      </View>
    </PlacePage>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  ways: {
    gap: spacing.card,
    maxWidth: grow(520),
    paddingTop: spacing.card,
    paddingHorizontal: spacing.page,
  },
  way: { alignItems: "flex-start", gap: spacing.close },
}));
