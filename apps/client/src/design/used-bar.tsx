import { View } from "react-native";
import { stylesFrom } from "./design";
import { Words } from "./words";

/** How much of something is used: its name, what it `says` beside it, or under it when they don't
 *  fit side by side, and a bar that `share` fills, from 0 to 1, or null while it isn't known. It's
 *  red when it needs a look. */
export function UsedBar({
  name,
  says,
  share,
  red = false,
}: {
  name: string;
  says: string;
  share: number | null;
  red?: boolean;
}) {
  const styles = useStyles();
  const filled = share !== null && {
    "aria-valuemin": 0,
    "aria-valuemax": 100,
    "aria-valuenow": Math.floor(share * 100),
  };
  return (
    <View role="meter" aria-label={name} aria-valuetext={says} {...filled} style={styles.used}>
      <View style={styles.words}>
        <Words kind="item" style={styles.name}>
          {name}
        </Words>
        <Words kind="facts" tone={red ? "red" : "label"} style={styles.says}>
          {says}
        </Words>
      </View>
      <View style={styles.groove}>
        {share === null ? null : (
          <View
            style={[
              styles.filled,
              red && styles.red,
              { width: `${Math.min(100, Math.max(1, share * 100))}%` },
            ]}
          />
        )}
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, sizes, spacing }) => ({
  used: { paddingTop: spacing.close + 1, paddingBottom: spacing.row },
  words: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: spacing.mark,
  },
  name: { flexGrow: 1, flexShrink: 1 },
  says: { flexShrink: 1, fontVariant: ["lining-nums", "tabular-nums"] },
  groove: {
    height: sizes.groove,
    marginTop: spacing.close - 1,
    borderRadius: sizes.groove / 2,
    backgroundColor: colours.groove,
    overflow: "hidden",
  },
  filled: { height: "100%", borderRadius: sizes.groove / 2, backgroundColor: colours.ink },
  red: { backgroundColor: colours.red },
}));
