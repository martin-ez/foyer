import { useEffect } from "react";
import { View } from "react-native";
import { backendUrl } from "../backend";
import { Button } from "../design/button";
import { Chooser } from "../design/chooser";
import { stylesFrom } from "../design/design";
import { PersonMark } from "../design/person";
import { UsedBar } from "../design/used-bar";
import { Words } from "../design/words";
import { PageRow } from "../frame/page-row";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { useHousehold, useView } from "../household/household-context";
import { AddMadeUpPages } from "../made-up/add-made-up-pages";
import { isLocalBackend } from "../made-up/local-backend";
import { isWorking } from "./connected-apps";
import { connectedApps } from "./connected-apps-of-household";
import { GoogleCalendarPart } from "./google-calendar-part";
import { chooseLook, type Look, look } from "./look";
import { settingsIds } from "./pages";
import { askToSignOut } from "./sign-out";
import { thisDevice } from "./this-device";
import { type ShownLimit, storageUsed, storageWords, syncingToday, syncingWords } from "./usage";
import { usageReading } from "./usage-of-household";

/** Settings: who is in the household and signing out, how Foyer looks on this device, the way to
 *  the household's paint, Google Calendar once the household can turn it on, the key of an iPhone's
 *  Shortcut, the apps that use Foyer as whoever is signed in, and how much of the free plan is used.
 *  On a local backend, also made-up pages. */
export function SettingsPage() {
  return (
    <PlacePage seed="me" name="Settings" hue="slate">
      <People />
      <SignOut />
      <Heading words="Look" />
      <LookChooser />
      <PageRow id={settingsIds.paint} name="Paint" />
      <GoogleCalendarPart />
      <PageRow leads id={settingsIds.shortcut} name="Shortcut" />
      <ConnectedAppsRow />
      <Heading words="Usage" />
      <Usage />
      <PageRow id={settingsIds.limits} name="All limits" />
      {isLocalBackend(new URL(backendUrl()).hostname) ? (
        <>
          <Heading words="Made-up pages" />
          <AddMadeUpPages />
        </>
      ) : null}
    </PlacePage>
  );
}

function People() {
  const household = useHousehold();
  const { memberId: me } = household;
  const members = useView(({ rows }) => rows.member);
  const styles = useStyles();
  const people = [...members.values()].sort(
    (a, b) => Number(b.id === me) - Number(a.id === me) || a.name.localeCompare(b.name),
  );
  return (
    <View role="list" aria-label="The household">
      {people.map(({ id, name }) => (
        <View key={id} role="listitem" style={styles.person}>
          <PersonMark name={name} pen={household.penOf(id)} />
          <Words kind="menuRow" style={styles.name}>
            {name}
          </Words>
          {id === me ? <Words kind="facts">You</Words> : null}
        </View>
      ))}
    </View>
  );
}

function SignOut() {
  const { connection, signOut } = useHousehold();
  const styles = useStyles();
  return (
    <View style={styles.signOut}>
      <Button
        title="Sign out"
        onPress={() => askToSignOut(connection.waiting.get().count, signOut)}
      />
    </View>
  );
}

function LookChooser() {
  const chosen = useStore(look);
  const styles = useStyles();
  const choices: { choice: Look; says: string }[] = [
    { choice: "device", says: `Like this ${thisDevice()}` },
    { choice: "light", says: "Light" },
    { choice: "dark", says: "Dark" },
  ];
  return (
    <View style={styles.look}>
      <Chooser name="Look" choices={choices} chosen={chosen} onChoose={chooseLook} />
    </View>
  );
}

function ConnectedAppsRow() {
  const { apps } = useStore(connectedApps.known);
  useEffect(() => {
    connectedApps.read();
  }, []);
  const count = apps?.filter(isWorking).length ?? 0;
  return (
    <PageRow
      leads
      id={settingsIds.connectedApps}
      name="Connected apps"
      {...(count > 0 && { says: String(count) })}
    />
  );
}

function Usage() {
  const { usage } = useStore(usageReading.known);
  const stopped = useStore(useHousehold().connection.limited);
  const styles = useStyles();
  useEffect(() => {
    usageReading.read();
  }, []);
  const now = Date.now();
  return (
    <View style={styles.usage}>
      <LimitBar limit={storageUsed(usage)} />
      <Note>{storageWords(usage)}</Note>
      <LimitBar limit={syncingToday(usage, stopped, now)} />
      <Note>{syncingWords(usage, stopped, now)}</Note>
    </View>
  );
}

/** One limit's bar. */
export function LimitBar({ limit: { name, says, share, close } }: { limit: ShownLimit }) {
  return <UsedBar name={name} says={says} share={share} red={close} />;
}

function Note({ children }: { children: string | null }) {
  const styles = useStyles();
  return children ? (
    <Words kind="text" style={styles.note}>
      {children}
    </Words>
  ) : null;
}

function Heading({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <Words kind="heading" role="heading" aria-level={2} style={styles.heading}>
      {words}
    </Words>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.largeMark,
    paddingVertical: spacing.mark,
    paddingHorizontal: spacing.page,
  },
  name: { flex: 1, minWidth: 0 },
  signOut: {
    alignItems: "flex-start",
    paddingTop: spacing.beside,
    paddingHorizontal: spacing.page,
  },
  heading: {
    paddingTop: spacing.page + spacing.close,
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
  look: { paddingVertical: spacing.close, paddingHorizontal: spacing.page },
  usage: { paddingHorizontal: spacing.page },
  note: { paddingBottom: spacing.beside },
}));
