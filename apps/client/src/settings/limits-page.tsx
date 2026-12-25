import { Fragment, useEffect } from "react";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { LimitBar, Note } from "./settings-page";
import { allLimits, whenWords } from "./usage";
import { usageReading } from "./usage-of-household";

/** Every limit of the free plan Foyer runs on, how much of each is used, when that was read, and
 *  when the daily ones start again. */
export function LimitsPage() {
  const { usage, failed } = useStore(usageReading.known);
  const styles = useStyles();
  useEffect(() => {
    usageReading.read();
  }, []);
  return (
    <PlacePage seed="me_use" name="All limits" hue="slate" wears="dab">
      <Words kind="text" style={styles.words}>
        Foyer runs on a free plan. The whole household shares its limits.
      </Words>
      {usage ? (
        <View style={styles.limits}>
          {allLimits(usage).map((limit) => (
            <Fragment key={limit.name}>
              <LimitBar limit={limit} />
              <Note>{limit.note}</Note>
            </Fragment>
          ))}
          <Words kind="detail" style={styles.when}>
            {whenWords(usage)}
          </Words>
        </View>
      ) : (
        <Words kind="text" tone="label" style={styles.words}>
          {failed ? "Foyer couldn’t read them just now." : "Reading…"}
        </Words>
      )}
    </PlacePage>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  words: { paddingHorizontal: spacing.page, paddingBottom: spacing.beside },
  limits: { paddingHorizontal: spacing.page },
  when: { paddingTop: spacing.beside },
}));
