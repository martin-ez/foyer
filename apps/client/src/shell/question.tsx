import { StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { Sheet, SheetBody, SheetHeading } from "./sheets";

/** One answer to a question: its words, and what answering it does. */
export type Answer = { title: string; onPress: () => void };

/** A question asked on a sheet before something changes, never after: what would change as its
 *  heading, what changes with it, then the answers. `keep` changes nothing and is what closing
 *  means; `go`, in ink, is the change asked about; `others`, between them, are other ways on. */
export function Question({
  question,
  detail,
  keep,
  others = [],
  go,
}: {
  question: string;
  detail?: string;
  keep: Answer;
  others?: Answer[];
  go: Answer;
}) {
  return (
    <Sheet label={question} asking onClose={keep.onPress}>
      <SheetHeading title={question} />
      <SheetBody>
        {detail ? <Text style={text.message}>{detail}</Text> : null}
        <View style={styles.answers}>
          <Button title={keep.title} onPress={keep.onPress} />
          {others.map((answer) => (
            <Button key={answer.title} title={answer.title} onPress={answer.onPress} />
          ))}
          <Button title={go.title} look="ink" onPress={go.onPress} />
        </View>
      </SheetBody>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  answers: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: spacing.small,
    paddingTop: spacing.small,
  },
});
