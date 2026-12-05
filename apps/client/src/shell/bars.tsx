import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { titleStyle, useLayout } from "../design/styles";
import { colours } from "../design/tokens";

/** A row of controls across the top of a view, wrapping onto more lines when it's narrow, inside
 *  the view's side margins. */
export function Bar({ children }: { children: ReactNode }) {
  const { margin } = useLayout();
  return <View style={[styles.bar, { paddingHorizontal: margin }]}>{children}</View>;
}

/** The bar along the top of a view: its controls, then the title of what it shows, then anything
 *  `after` it. */
export function TitleBar({
  title,
  after,
  children,
}: {
  title: string;
  after?: ReactNode;
  children?: ReactNode;
}) {
  const layout = useLayout();
  return (
    <Bar>
      {children}
      <Text style={[titleStyle(layout), styles.title]} accessibilityRole="header">
        {title}
      </Text>
      {after}
    </Bar>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    backgroundColor: colours.surface,
    borderBottomColor: colours.rule,
    borderBottomWidth: 1,
  },
  title: { flexGrow: 1 },
});
