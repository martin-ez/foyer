import type { PageSize } from "@foyer/shared";
import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useState } from "react";
import { Animated, Platform, StyleSheet, Text, View } from "react-native";
import { moveAt } from "../design/motion";
import { notebookPrint, paces, textStyle } from "../design/tokens";
import { SpaceName } from "../spaces/space-tab";

const useNativeDriver = Platform.OS !== "web";

/** What a note's first page prints at its top, in its points: the note's `title`, once it has one,
 *  and under it, beside its space's tab, the space and the `day` it was made, such as "Garden
 *  plans · 29 November 2026". With `printIn`, it's printed in as it first shows, as on a fresh
 *  page turned to, at the Ink pace. */
export function NotebookHead({
  page,
  title,
  space,
  day,
  printIn = false,
}: {
  page: PageSize;
  title?: string;
  space: Pick<Space, "kind" | "name" | "colour">;
  day?: string;
  printIn?: boolean;
}) {
  const [printed] = useState(() => new Animated.Value(printIn ? 0 : 1));
  useEffect(() => {
    if (!printIn) {
      printed.setValue(1);
      return;
    }
    const printing = moveAt(printed, 1, paces.ink, useNativeDriver);
    printing.start();
    return () => printing.stop();
  }, [printed, printIn]);
  const { sides } = notebookPrint.guides;
  const { head } = notebookPrint;
  const width = Math.max(0, page.width - sides * 2);
  return (
    <Animated.View
      style={[
        styles.head,
        { width: page.width, height: notebookPrint.guides.top, opacity: printed },
      ]}
    >
      {title ? (
        <Text
          numberOfLines={1}
          style={[styles.at, { left: sides, top: head.title.top, width }, titleLook]}
        >
          {title}
        </Text>
      ) : null}
      <View style={[styles.at, { left: sides, top: head.line.top, width }]}>
        <SpaceName space={space} style={lineLook}>
          {day ? ` · ${day}` : null}
        </SpaceName>
      </View>
    </Animated.View>
  );
}

const titleLook = textStyle(notebookPrint.head.title.look);
const lineLook = textStyle(notebookPrint.head.line.look);

const styles = StyleSheet.create({
  head: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  at: { position: "absolute" },
});
