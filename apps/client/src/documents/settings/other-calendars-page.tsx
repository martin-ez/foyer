import { useEffect } from "react";
import { stylesFrom } from "../design/design";
import { Switch } from "../design/switch";
import { Words } from "../design/words";
import { messages } from "../frame/messages";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { clock } from "../household/clock";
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

function Quiet({ words }: { words: string }) {
  const styles = useStyles();
  return (
    <Words kind="text" tone="label" style={styles.words}>
      {words}
    </Words>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
}));
