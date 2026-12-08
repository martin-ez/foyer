import { ConnectError } from "@connectrpc/connect";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { usageClient } from "../backend/backend";
import { text, textState } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { describeUsage, type UsageDescription, type UsageNumber } from "./describe-usage";

/** How much of Cloudflare's free plan Foyer's account uses, read once when it appears: each number
 *  against its limit, the preview's part of it, and when they were read. */
export function UsagePanel() {
  const [usage, setUsage] = useState<UsageDescription | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    usageClient.getUsage({}).then(
      (answer) => shown && setUsage(describeUsage(answer)),
      (error) =>
        shown && setProblem(`Couldn't read the numbers: ${ConnectError.from(error).rawMessage}`),
    );
    return () => {
      shown = false;
    };
  }, []);

  return (
    <View style={styles.panel}>
      <Text style={styles.heading} role="heading">
        Usage
      </Text>
      <Text style={styles.line}>How much of Cloudflare's free plan Foyer's account uses.</Text>
      {problem ? (
        <Text style={styles.problem}>{problem}</Text>
      ) : usage ? (
        <>
          {usage.numbers.map((number) => (
            <UsageEntry key={number.label} number={number} />
          ))}
          {usage.missing ? <Text style={styles.line}>{usage.missing}</Text> : null}
          {usage.when ? <Text style={styles.line}>{usage.when}</Text> : null}
        </>
      ) : (
        <Text style={styles.line}>Reading the numbers…</Text>
      )}
    </View>
  );
}

function UsageEntry({ number }: { number: UsageNumber }) {
  const { label, amount, fromPreview, share, atLimit } = number;
  return (
    <View style={styles.entry} role="group" aria-label={label}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.amount, atLimit && textState.alert]}>{amount}</Text>
      <View style={styles.meter} aria-hidden>
        <View style={styles.track} />
        <View style={[styles.used, { width: `${share * 100}%` }, atLimit && styles.full]} />
      </View>
      {fromPreview ? <Text style={styles.line}>{fromPreview}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.small, maxWidth: sizes.panel },
  heading: text.heading,
  line: text.detail,
  problem: { ...text.detail, ...textState.alert },
  entry: { gap: spacing.extraSmall, paddingTop: spacing.extraSmall },
  label: text.label,
  amount: text.message,
  meter: { height: lines.writing, justifyContent: "center" },
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    height: lines.hairline,
    backgroundColor: colours.rule,
  },
  used: { height: lines.writing, borderRadius: radii.round, backgroundColor: colours.black },
  full: { backgroundColor: colours.red },
});
