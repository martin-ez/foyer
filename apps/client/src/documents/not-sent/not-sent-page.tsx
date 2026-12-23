import { useState } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { TickedRow } from "../frame/item-row";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { dayAt, timeAt, useClock } from "../household/clock";
import { dayWords } from "../household/date-words";
import { useHousehold } from "../household/household-context";
import { thisDevice } from "../settings/device-name";
import { doneWords, notSent } from "./not-sent";

/** What the member did before the switch that this device never sent, in words, each to tick off
 *  once they've done it again or no longer need it. */
export function NotSentPage() {
  const household = useHousehold();
  const { today } = useClock();
  const ticked = useStore(notSent.ticked);
  const [gone] = useState(ticked);
  const listed = useStore(notSent.all).filter(({ id }) => !gone.has(id));
  const styles = useStyles();
  return (
    <PlacePage seed="not-sent" name="Not sent" hue="slate" wears="dab">
      <Words kind="text" style={styles.words}>
        {listed.length === 0
          ? "Everything you did before the switch was sent."
          : `You did these on this ${thisDevice()} before the switch, and they were never sent. Do again what still matters, then tick it off.`}
      </Words>
      <View role="list">
        {listed.map(({ id, words, times, at }) => (
          <TickedRow
            key={id}
            name={words}
            hue="slate"
            details={{
              when: doneWords({ day: dayWords(dayAt(at), today), time: timeAt(at), times }),
            }}
            {...(ticked.has(id) ? { tickedBy: household.penOf(household.memberId) } : {})}
            onTick={() => notSent.tick(id)}
          />
        ))}
      </View>
    </PlacePage>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
}));
