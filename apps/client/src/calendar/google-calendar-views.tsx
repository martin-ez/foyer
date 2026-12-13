import { ConnectError } from "@connectrpc/connect";
import type { GoogleConnection } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { calendarClient } from "../backend/backend";
import { Button } from "../design/buttons";
import { text, textState, useLayout } from "../design/styles";
import { colours, lines, sizes, spacing } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { useOfferUndo } from "../shell/undo-message";
import { connectGoogleCalendar, problemFromConnecting } from "./connect-google";
import { describeConnection, needsReconnecting, shareReminder } from "./google-calendar";
import { OtherCalendarsPanel } from "./other-calendars-panel";

/** The member's connection to Google Calendar, and ways to change it. */
export type GoogleCalendar = {
  connection: GoogleConnection | null;
  /** Why connecting or disconnecting just didn't work, in a sentence. */
  problem?: string;
  /** Why connecting didn't work, when the web app has just come back from Google without
   *  connecting. */
  cameBackWith?: string;
  busy: boolean;
  /** Connects, or connects again, asking to read the member's other calendars too with
   *  `otherCalendars`, or when they already show some. */
  connect: (otherCalendars?: boolean) => void;
  disconnect: () => void;
};

const GoogleCalendarContext = createContext<GoogleCalendar | null>(null);

/** Shares the member's connection to Google Calendar, and why connecting just didn't work, with
 *  every view inside it, which reads them with `useGoogleCalendar`. Needs a `HouseholdProvider`. */
export function GoogleCalendarProvider({ children }: { children: ReactNode }) {
  const { state } = useHousehold();
  const [problem, setProblem] = useState<string>();
  const [cameBackWith, setCameBackWith] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const returned = problemFromConnecting();
    setProblem(returned);
    setCameBackWith(returned);
  }, []);

  const attempt = async (what: string, action: () => Promise<string | undefined>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      setProblem(await action());
    } catch (error) {
      setProblem(`Couldn't ${what}: ${ConnectError.from(error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const calendar: GoogleCalendar = {
    connection: state.googleConnection,
    problem,
    cameBackWith,
    busy,
    connect: (otherCalendars = state.otherCalendars.size > 0) =>
      attempt("connect Google Calendar", () =>
        connectGoogleCalendar(calendarClient, otherCalendars),
      ),
    disconnect: () =>
      attempt("disconnect Google Calendar", async () => {
        await calendarClient.disconnect({});
        return undefined;
      }),
  };
  return <GoogleCalendarContext value={calendar}>{children}</GoogleCalendarContext>;
}

/** The Google Calendar of the `GoogleCalendarProvider` around the calling component. */
export function useGoogleCalendar(): GoogleCalendar {
  const calendar = use(GoogleCalendarContext);
  if (!calendar) throw new Error("useGoogleCalendar needs a GoogleCalendarProvider around it.");
  return calendar;
}

/** The account menu's entry for Google Calendar, the one place Foyer asks to connect it: where the
 *  member's connection stands, with ways to connect, reconnect or disconnect, and once connected
 *  the member's other calendars to show. Disconnecting asks first. */
export function GoogleCalendarEntry() {
  const { connection, problem, busy, connect, disconnect } = useGoogleCalendar();
  const [confirming, setConfirming] = useState(false);
  const [othersShown, setOthersShown] = useState(false);
  const reconnect = needsReconnecting(connection);
  const connected = connection !== null && !reconnect;

  return (
    <View style={styles.entry}>
      <Text style={reconnect ? styles.problem : styles.line}>
        Google Calendar: {describeConnection(connection)}
      </Text>
      {connection ? null : (
        <Text style={styles.line}>
          Connect it to keep a Google calendar for each of your spaces.
        </Text>
      )}
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
      {confirming ? (
        <View style={styles.entry}>
          <Text style={styles.line}>
            The calendars in your Google account pause until you connect again. They stay in Google.
            Foyer stops showing your other calendars.
          </Text>
          <View style={styles.row}>
            <Button
              title="Disconnect"
              look="ink"
              onPress={() => {
                setConfirming(false);
                disconnect();
              }}
            />
            <Button title="Stay connected" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          {connection && !reconnect ? null : (
            <Button
              title={reconnect ? "Reconnect Google Calendar" : "Connect Google Calendar"}
              look="ink"
              disabled={busy}
              onPress={() => connect()}
            />
          )}
          {connected ? (
            <Button
              title={othersShown ? "Hide other calendars" : "Other calendars"}
              onPress={() => setOthersShown(!othersShown)}
            />
          ) : null}
          {connection ? (
            <Button
              title="Disconnect Google Calendar"
              disabled={busy}
              onPress={() => setConfirming(true)}
            />
          ) : null}
        </View>
      )}
      {connected && othersShown && !confirming ? (
        <OtherCalendarsPanel allow={() => connect(true)} busy={busy} />
      ) : null}
    </View>
  );
}

/** Says at the foot of the view why connecting Google Calendar didn't work, when the web app comes
 *  back from Google without connecting: coming back closes the account menu it was started from.
 *  Needs `OffersUndo` around it. */
export function WhyConnectingFailed() {
  const { cameBackWith } = useGoogleCalendar();
  const offer = useOfferUndo();
  useEffect(() => {
    if (cameBackWith) offer({ message: cameBackWith });
  }, [cameBackWith, offer]);
  return null;
}

/** Reminds the member whose Google account holds a shared space's calendar to share it with the
 *  household, which only Google Calendar can do, at the top of the space's list. Foyer can't tell
 *  once it's shared, so it stays while the member holds the calendar. */
export function ShareCalendarReminder({ space }: { space: Space }) {
  const { member } = useHousehold();
  const { margin } = useLayout();
  const reminder = shareReminder(space, member.id);
  if (!reminder) return null;
  return (
    <View style={[styles.prompt, { paddingHorizontal: margin }]}>
      <Text style={[styles.line, styles.grow]}>{reminder}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { gap: spacing.extraSmall, maxWidth: sizes.panel },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
  grow: { flex: 1, gap: spacing.extraSmall },
  line: text.detail,
  problem: { ...text.detail, ...textState.alert },
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderBottomColor: colours.rule,
    borderBottomWidth: lines.hairline,
  },
});
