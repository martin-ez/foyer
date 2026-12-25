import { useEffect } from "react";
import { View } from "react-native";
import { UnderlinedButton } from "../design/button";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { messages } from "../frame/messages";
import { useStore } from "../frame/store";
import { byDay, canUndo, type ShownDid, underDid } from "./app-history";
import { appHistories } from "./connected-apps-of-household";
import { Problem } from "./google-calendar-part";

/** What an app did in the last 30 days, by day, newest first, each thing with a way to undo it. */
export function AppHistoryPart({ appId }: { appId: string }) {
  const { did, failed } = useStore(appHistories.of(appId));
  const styles = useStyles();
  useEffect(() => {
    appHistories.read(appId);
  }, [appId]);
  return (
    <>
      <View role="heading" aria-level={2} style={styles.heading}>
        <Words kind="heading">What it did</Words>
      </View>
      <Words kind="text" style={styles.words}>
        The last 30 days. Only you see this.
      </Words>
      {did === null && failed ? (
        <Problem
          words="Foyer couldn’t read it"
          offers={{ title: "Try again", onPress: () => appHistories.read(appId) }}
        />
      ) : null}
      {did === null && !failed ? <Said words="Reading…" /> : null}
      {did?.length === 0 ? <Said words="It hasn’t changed anything." /> : null}
      {byDay(did ?? [], Date.now()).map(({ day, name, did: thatDay }) => (
        <View key={day}>
          <Words kind="part" style={styles.day}>
            {name}
          </Words>
          {thatDay.map((each) => (
            <DidRow key={each.id} appId={appId} did={each} />
          ))}
        </View>
      ))}
    </>
  );
}

function DidRow({ appId, did }: { appId: string; did: ShownDid }) {
  const { what, undone, undoing } = did;
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={styles.what}>
        <Words kind="item" {...(undone ? { tone: "past" as const } : {})}>
          {what}
        </Words>
        <Words kind="part">{underDid(did)}</Words>
      </View>
      {canUndo(did) ? (
        <UnderlinedButton
          title="Undo"
          label={`Undo: ${what}`}
          onPress={() => undo(appId, did.id)}
        />
      ) : null}
      {undone || undoing ? <Words kind="tool">{undone ? "Undone" : "Undoing…"}</Words> : null}
    </View>
  );
}

function Said({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <Words kind="text" tone="label" style={styles.words}>
      {words}
    </Words>
  );
}

async function undo(appId: string, id: string) {
  if (await appHistories.undo(appId, id)) return;
  messages.say("Undoing that didn’t work. Try again in a moment");
}

const useStyles = stylesFrom(({ sizes, spacing }) => ({
  heading: {
    paddingTop: spacing.page + spacing.close,
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
  words: { paddingHorizontal: spacing.page },
  day: {
    paddingTop: spacing.beside,
    paddingBottom: spacing.names,
    paddingHorizontal: spacing.page,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.edge,
    minHeight: sizes.touch,
    paddingVertical: spacing.close - 1,
    paddingHorizontal: spacing.page,
  },
  what: { flex: 1, minWidth: 0 },
}));
