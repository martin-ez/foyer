import { Code, ConnectError } from "@connectrpc/connect";
import type { GoogleCalendar as ListedCalendar } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { calendarClient } from "../backend/backend";
import { Button, Chip } from "../design/buttons";
import { text, textState } from "../design/styles";
import { sizes, spacing } from "../design/tokens";

type Listing =
  | { kind: "reading" }
  | { kind: "not-allowed" }
  | { kind: "listed"; calendars: ListedCalendar[] }
  | { kind: "problem"; problem: string };

/** The calendars in the member's Google account other than Foyer's, read when it appears, each a
 *  choice the member turns on to paint its events on their Calendar, for them alone. Until they let
 *  Foyer read their calendars, it says what it does and asks Google with `allow`. */
export function OtherCalendarsPanel({ allow, busy }: { allow: () => void; busy: boolean }) {
  const [listing, setListing] = useState<Listing>({ kind: "reading" });
  const [changing, setChanging] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    calendarClient.listGoogleCalendars({}).then(
      ({ calendars }) => shown && setListing({ kind: "listed", calendars }),
      (error) => {
        if (!shown) return;
        const refused = ConnectError.from(error);
        setListing(
          refused.code === Code.FailedPrecondition
            ? { kind: "not-allowed" }
            : { kind: "problem", problem: `Couldn't list them: ${refused.rawMessage}` },
        );
      },
    );
    return () => {
      shown = false;
    };
  }, []);

  const toggle = async (calendar: ListedCalendar) => {
    setChanging(calendar.googleCalendarId);
    setProblem(null);
    try {
      let otherCalendarId = "";
      if (calendar.otherCalendarId) {
        await calendarClient.hideGoogleCalendar({ otherCalendarId: calendar.otherCalendarId });
      } else {
        const shown = await calendarClient.showGoogleCalendar({
          googleCalendarId: calendar.googleCalendarId,
        });
        otherCalendarId = shown.otherCalendarId;
      }
      setListing((was) =>
        was.kind === "listed"
          ? {
              kind: "listed",
              calendars: was.calendars.map((each) =>
                each.googleCalendarId === calendar.googleCalendarId
                  ? { ...each, otherCalendarId }
                  : each,
              ),
            }
          : was,
      );
    } catch (error) {
      setProblem(`Couldn't change ${calendar.name}: ${ConnectError.from(error).rawMessage}`);
    } finally {
      setChanging(null);
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.heading} role="heading">
        Other calendars
      </Text>
      <Text style={styles.line}>
        Paint the events of your other Google calendars, such as work or a team's fixtures, on your
        Calendar, to plan around. Only you see them, and Foyer never changes them.
      </Text>
      {listing.kind === "reading" ? <Text style={styles.line}>Reading your calendars…</Text> : null}
      {listing.kind === "problem" ? <Text style={styles.problem}>{listing.problem}</Text> : null}
      {listing.kind === "not-allowed" ? (
        <View style={styles.panel}>
          <Text style={styles.line}>
            Google asks you first to let Foyer see your calendars and their events.
          </Text>
          <View style={styles.row}>
            <Button title="Let Foyer see them" look="ink" disabled={busy} onPress={allow} />
          </View>
        </View>
      ) : null}
      {listing.kind === "listed" ? (
        listing.calendars.length === 0 ? (
          <Text style={styles.line}>
            Your Google account has no other calendars. A calendar added in Google Calendar, such as
            from a URL, shows here.
          </Text>
        ) : (
          <View style={styles.row} role="group" aria-label="Your Google calendars">
            {listing.calendars.map((calendar) => (
              <Chip
                key={calendar.googleCalendarId}
                title={calendar.busyOnly ? `${calendar.name} · when busy` : calendar.name}
                label={calendar.busyOnly ? `${calendar.name}, only when busy` : calendar.name}
                checked={calendar.otherCalendarId !== ""}
                faint={changing === calendar.googleCalendarId}
                onPress={() => {
                  if (changing === null) void toggle(calendar);
                }}
              />
            ))}
          </View>
        )
      ) : null}
      {problem ? <Text style={styles.problem}>{problem}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.small, maxWidth: sizes.panel },
  heading: text.heading,
  line: text.detail,
  problem: { ...text.detail, ...textState.alert },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
});
