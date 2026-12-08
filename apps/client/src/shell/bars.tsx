import { createContext, type ReactNode, use } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useLayout } from "../design/styles";
import { colours, lines, spacing } from "../design/tokens";

/** How far in from a bar's ends its controls start, in place of the view's side margins, as on a
 *  page opened in front of the view, which lies wider than its desk. */
export const BarInsetContext = createContext<number | null>(null);

/** A row of controls across the top of a view, wrapping onto more lines when it's narrow, inside
 *  the view's side margins. With `oneLine`, it keeps them on one line on a phone, which scrolls
 *  sideways, to leave the view the room it needs. */
export function Bar({ children, oneLine = false }: { children: ReactNode; oneLine?: boolean }) {
  const { margin: viewMargin, wide } = useLayout();
  const margin = use(BarInsetContext) ?? viewMargin;
  if (oneLine && !wide) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.line}
        contentContainerStyle={[styles.bar, styles.oneLine, { paddingHorizontal: margin }]}
      >
        {children}
      </ScrollView>
    );
  }
  return <View style={[styles.bar, { paddingHorizontal: margin }]}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.small,
    paddingVertical: spacing.small,
    backgroundColor: colours.surface,
    borderBottomColor: colours.rule,
    borderBottomWidth: lines.hairline,
  },
  line: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: colours.surface,
    borderBottomColor: colours.rule,
    borderBottomWidth: lines.hairline,
  },
  oneLine: { flexWrap: "nowrap", borderBottomWidth: 0 },
});
