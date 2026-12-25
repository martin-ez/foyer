import { useEffect } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { Switch } from "../design/switch";
import { Words } from "../design/words";
import { messages } from "../frame/messages";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { clock } from "../household/clock";
import { useView } from "../household/household-context";
import { Problem, useGoogleConnection } from "./google-calendar-part";
import { googleCalendar } from "./google-of-household";

/** The other calendars in someone's Google account, each with a switch that shows it on their own
 *  calendar in Foyer. */
export function OtherCalendarsPage() {
  const isConnected = useGoogleConnection() !== null;
  const { calendars, problem } = useStore(googleCalendar.others);
  const didNotConnect = useStore(googleCalendar.problem);
  const styles = useStyles();
  useEffect(() => {
    if (isConnected) googleCalendar.read();
  }, [isConnected]);
  const connect = () => googleCalendar.connect(clock.get().timeZone);
  const isRefused = problem === "not-allowed";
  return (
    <PlacePage seed="me_cals" name="Other calendars" hue="slate" wears="dab">
      {isConnected && !isRefused && calendars?.length !== 0 ? <InMonthSwitch /> : null}
      <Words kind="text" style={styles.words}>
        Turn on the ones to see on your calendar here. Only you see them, and Foyer never changes
        them.
      </Words>
      {!isConnected ? (
        <Quiet words="Google Calendar is off. Turn it on in Settings." />
      ) : isRefused ? (
        <Problem
          words={didNotConnect ?? "Google doesn’t let Foyer see them"}
          offers={{ title: "Connect again", onPress: connect }}
        />
      ) : calendars ? (
        calendars.map(({ googleId, name, shown }) => (
          <Switch
            key={googleId}
            name={name || "No name"}
            on={shown}
            onChange={async (on) => {
              const worked = await googleCalendar.show(googleId, on);
              if (!worked) messages.say("Google couldn’t be reached. Try again in a moment");
            }}
          />
        ))
      ) : (
        <Quiet words={problem ? "Foyer couldn’t read them just now." : "Reading…"} />
      )}
      {isConnected && calendars?.length === 0 ? (
        <Quiet words="There are no others in your Google account." />
      ) : null}
    </PlacePage>
  );
}

function InMonthSwitch() {
  const shows = useView((view) => view.showsOthersInMonth);
  const choosing = useStore(googleCalendar.inMonth);
  const styles = useStyles();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the household says so by its answer.
  useEffect(() => googleCalendar.monthSettled(), [shows]);
  return (
    <View style={styles.inMonth}>
      <Switch
        name="Show them in the month"
        on={choosing ?? shows}
        onChange={async (on) => {
          const worked = await googleCalendar.showInMonth(on);
          if (!worked) messages.say("Foyer couldn’t be reached. Try again in a moment");
        }}
      />
    </View>
  );
}

function Quiet({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <Words kind="text" tone="label" style={styles.words}>
      {words}
    </Words>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  inMonth: { paddingBottom: spacing.heading },
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
}));
