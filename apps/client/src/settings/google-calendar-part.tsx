import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { useEffect } from "react";
import { View } from "react-native";
import { Button } from "../design/button";
import { stylesFrom } from "../design/design";
import { Switch } from "../design/switch";
import { Words } from "../design/words";
import { PageRow } from "../frame/page-row";
import { useStore } from "../frame/store";
import { clock } from "../household/clock";
import { useHousehold, useView } from "../household/household-context";
import { googleStateOf, shownWords } from "./google-calendar";
import { googleCalendar } from "./google-of-household";
import { settingsIds } from "./pages";

/** How Google Calendar is for whoever is signed in, or null while it's off. */
export function useGoogleConnection(): GoogleConnectionState | null {
  const { memberId } = useHousehold();
  return useView(({ rows }) => googleStateOf(rows, memberId));
}

/** The switch for Google Calendar, for whoever is signed in. Under it once it's on, the way to their
 *  other calendars, and what's wrong when Google has stopped letting Foyer in or won't make their
 *  calendar. Nothing while the household can't turn it on. */
export function GoogleCalendarPart() {
  const canTurnOn = useView(({ rows }) => rows.household?.googleCalendar ?? false);
  return canTurnOn ? <GoogleCalendarSwitch /> : null;
}

function GoogleCalendarSwitch() {
  const state = useGoogleConnection();
  const turning = useStore(googleCalendar.turning);
  const problem = useStore(googleCalendar.problem);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the household says so by its state.
  useEffect(() => googleCalendar.settled(), [state]);
  useEffect(() => () => googleCalendar.left(), []);
  const connect = () => googleCalendar.connect(clock.get().timeZone);
  const isOn = turning ?? state !== null;
  const { NEEDS_CONNECTING_AGAIN, CALENDAR_REFUSED, CONNECTED } = GoogleConnectionState;
  const isStopped = isOn && state === NEEDS_CONNECTING_AGAIN;
  const isRefused = isOn && state === CALENDAR_REFUSED;
  return (
    <>
      <Switch
        leads
        name="Google Calendar"
        on={isOn}
        onChange={(on) => (on ? connect() : googleCalendar.turnOff())}
      />
      {problem ? <Problem words={problem} /> : null}
      {isStopped ? (
        <Problem
          words="Google has stopped letting Foyer in"
          offers={{ title: "Connect again", onPress: connect }}
        />
      ) : null}
      {isRefused ? (
        <Problem words="Google hasn’t let Foyer make its calendar yet. Foyer keeps trying." />
      ) : null}
      {isRefused || (isOn && state === CONNECTED) ? <OtherCalendarsRow /> : null}
    </>
  );
}

function OtherCalendarsRow() {
  const known = useStore(googleCalendar.others);
  const showing = useView(({ rows }) => rows.otherCalendar.size);
  useEffect(() => {
    googleCalendar.read();
  }, []);
  return (
    <PageRow
      id={settingsIds.otherCalendars}
      name="Other calendars"
      says={shownWords(known, showing)}
    />
  );
}

/** What's wrong with Google Calendar, in red, with a button for what helps, when something does. */
export function Problem({
  words,
  offers,
}: {
  words: string;
  offers?: { title: string; onPress: () => void };
}) {
  const styles = useStyles();
  return (
    <View role="alert" style={styles.problem}>
      <Words kind="problem" style={styles.words}>
        {words}
      </Words>
      {offers ? <Button main title={offers.title} onPress={offers.onPress} /> : null}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  problem: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.heading,
    rowGap: spacing.beside,
    paddingTop: spacing.close - 2,
    paddingHorizontal: spacing.page,
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: grow(170) },
}));
