import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { messages, named } from "../frame/messages";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { useReadInSight } from "../frame/use-read-in-sight";
import { AppHistoryPart } from "./app-history-part";
import { appWords, type ConnectedApp, isWorking } from "./connected-apps";
import { appHistories, connectedApps } from "./connected-apps-of-household";
import { connectionPageId } from "./pages";
import { useClosePage } from "./use-close-page";

/** An app that uses Foyer as whoever is signed in: when it was connected and last used, the way to
 *  remove it, and what it did, which also stays a while once it's removed. */
export function ConnectionPage({ connectionId }: { connectionId: string }) {
  const { apps, failed } = useStore(connectedApps.known);
  const close = useClosePage(connectionPageId(connectionId));
  const styles = useStyles();
  useReadInSight(() => {
    connectedApps.read();
    appHistories.read(connectionId);
  });
  const app = apps?.find(({ id }) => id === connectionId);
  const seed = connectionPageId(connectionId);
  return (
    <PlacePage seed={seed} name={app?.name ?? "Connected app"} hue="slate" wears="dab">
      <Words kind="text" tone={app ? "strong" : "label"} style={styles.words}>
        {app
          ? appWords(app, Date.now())
          : apps
            ? "It isn’t connected any more."
            : failed
              ? "Foyer couldn’t read it just now."
              : "Reading…"}
      </Words>
      {app && isWorking(app) ? (
        <View style={styles.remove}>
          <Button
            title="Remove"
            onPress={() => {
              close();
              remove(app);
            }}
          />
        </View>
      ) : null}
      {app ? <AppHistoryPart appId={connectionId} /> : null}
    </PlacePage>
  );
}

async function remove({ id, name }: ConnectedApp) {
  const removing = connectedApps.remove(id);
  messages.say(`${named(name)} is removed`, () => restore(id, name));
  if (!(await removing)) messages.say(`Removing ${named(name)} didn’t work. Try again in a moment`);
}

async function restore(id: string, name: string) {
  const worked = await connectedApps.restore(id);
  if (!worked) messages.say(`${named(name)} couldn’t be connected again`);
}

const useStyles = stylesFrom(({ spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  remove: { alignItems: "flex-start", paddingTop: spacing.close, paddingHorizontal: spacing.page },
}));
