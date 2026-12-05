import { TabList, TabSlot, Tabs, TabTrigger, type TabTriggerSlotProps } from "expo-router/ui";
import { useState } from "react";
import { Button, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackendStatus } from "../backend/backend-status";
import { GoogleCalendarEntry } from "../calendar/google-calendar-views";
import { CapturePanel } from "../capture/capture-panel";
import { ShortcutsPanel } from "../capture/shortcuts-panel";
import { choice, chosen, printed, sheet, text, useLayout } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { SignedInAs } from "../session/session-screens";
import type { SyncStatus } from "../sync/household-sync";
import { useFirstScreen } from "./first-screen";
import { FirstScreenPicker } from "./first-screen-picker";
import { useHousehold } from "./household";
import { ThrowWhenAsked } from "./throw-when-asked";
import { ViewBoundary } from "./view-boundary";

const statusLines: Record<SyncStatus, string> = {
  connecting: "Connecting…",
  "catching-up": "Catching up…",
  "up-to-date": "Up to date",
  offline: "Offline. Changes are sent once it's back.",
  "signed-out": "Signed out",
  "another-member": "Someone else signed in. Opening Foyer as them…",
};

/** The frame around Foyer's views: a bar to move between them, along the bottom of narrow windows
 *  and the side of wider ones, with Capture, the sync status and an account menu, beside the open
 *  view and anything sync couldn't do. The Overview is in the bar only while it's the first screen. */
export function AppShell() {
  const { wide: side } = useLayout();
  const insets = useSafeAreaInsets();
  const [accountShown, setAccountShown] = useState(false);
  const [captureShown, setCaptureShown] = useState(false);
  const [firstScreen] = useFirstScreen();
  const bar = (
    <TabList style={side ? styles.sideBar : styles.bottomBar} accessibilityRole="tablist">
      <TabTrigger name="overview" href="/overview" asChild>
        <Destination label="Overview" hidden={firstScreen !== "overview"} />
      </TabTrigger>
      <TabTrigger name="calendar" href="/calendar" asChild>
        <Destination label="Calendar" />
      </TabTrigger>
      <TabTrigger name="notebook" href="/notebook" asChild>
        <Destination label="Notebook" />
      </TabTrigger>
      <TabTrigger name="tasks" href="/tasks" asChild>
        <Destination label="Tasks" />
      </TabTrigger>
      <Button title="Capture" onPress={() => setCaptureShown(!captureShown)} />
      <View style={side ? styles.sideEnd : styles.bottomEnd}>
        <SyncLine />
        <Button
          title={accountShown ? "Hide account" : "Account"}
          onPress={() => setAccountShown(!accountShown)}
        />
      </View>
    </TabList>
  );

  return (
    <Tabs
      options={{ backBehavior: "history" }}
      style={[
        side ? styles.row : styles.column,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {side ? bar : null}
      <View style={styles.open}>
        {captureShown ? <CapturePanel onClose={() => setCaptureShown(false)} /> : null}
        <Problems />
        <ViewBoundary>
          <TabSlot style={styles.fill} />
          {ThrowWhenAsked ? <ThrowWhenAsked /> : null}
        </ViewBoundary>
        {accountShown ? <AccountPanel alongSide={side} /> : null}
      </View>
      {side ? null : bar}
    </Tabs>
  );
}

function Destination({
  label,
  hidden = false,
  isFocused,
  ...props
}: Omit<TabTriggerSlotProps, "ref"> & { label: string; hidden?: boolean }) {
  if (hidden && !isFocused) return null;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      aria-selected={isFocused}
      style={[styles.destination, isFocused ? styles.focused : null]}
    >
      <Text style={[styles.label, isFocused ? styles.focusedLabel : null]}>{label}</Text>
    </Pressable>
  );
}

function SyncLine() {
  const { state } = useHousehold();
  const unsaved = state.unsaved > 0 ? ` · ${state.unsaved} not saved yet` : "";
  return (
    <Text style={styles.line}>
      {statusLines[state.status]}
      {unsaved}
    </Text>
  );
}

function AccountPanel({ alongSide }: { alongSide: boolean }) {
  const { member, state, signOut } = useHousehold();
  const [shortcutsShown, setShortcutsShown] = useState(false);
  return (
    <View style={[styles.panel, alongSide ? styles.panelLeft : styles.panelRight]}>
      <SignedInAs member={member} unsaved={state.unsaved} onSignOut={signOut} />
      <GoogleCalendarEntry />
      <BackendStatus />
      <FirstScreenPicker />
      <Button
        title={shortcutsShown ? "Hide Shortcuts" : "Shortcuts"}
        onPress={() => setShortcutsShown(!shortcutsShown)}
      />
      {shortcutsShown ? <ShortcutsPanel /> : null}
    </View>
  );
}

function Problems() {
  const { state, sync } = useHousehold();
  if (state.problems.length === 0) return null;
  return (
    <View style={styles.problems}>
      <View style={styles.fill}>
        {state.problems.map((problem) => (
          <Text key={problem} style={styles.problem}>
            {problem}
          </Text>
        ))}
      </View>
      <Button title="Dismiss" onPress={() => sync.dismissProblems()} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  open: { flex: 1, overflow: "hidden" },
  row: { flex: 1, flexDirection: "row", backgroundColor: colours.surface },
  column: { flex: 1, flexDirection: "column", backgroundColor: colours.surface },
  sideBar: {
    width: sizes.sideBar,
    flexDirection: "column",
    justifyContent: "flex-start",
    gap: spacing.smaller,
    padding: spacing.medium,
    borderRightColor: colours.rule,
    borderRightWidth: lines.border,
  },
  bottomBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    alignItems: "center",
    columnGap: spacing.smaller,
    paddingHorizontal: spacing.medium,
    paddingBottom: spacing.smaller,
    borderTopColor: colours.rule,
    borderTopWidth: lines.border,
  },
  sideEnd: { marginTop: "auto", gap: spacing.medium },
  bottomEnd: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
  },
  destination: { ...choice, borderRadius: radii.corner },
  focused: chosen,
  label: text.body,
  focusedLabel: printed.semiBold,
  line: text.line,
  panel: {
    ...sheet,
    position: "absolute",
    bottom: spacing.medium,
    gap: spacing.medium,
    padding: spacing.large,
  },
  panelLeft: { left: spacing.large },
  panelRight: { right: spacing.large },
  problems: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    paddingHorizontal: spacing.large,
    paddingVertical: spacing.medium,
    borderBottomColor: colours.rule,
    borderBottomWidth: lines.border,
  },
  problem: text.problem,
});
