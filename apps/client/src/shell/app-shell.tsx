import { TabList, TabSlot, Tabs, TabTrigger, type TabTriggerSlotProps } from "expo-router/ui";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackendStatus } from "../backend/backend-status";
import { GoogleCalendarEntry } from "../calendar/google-calendar-views";
import { CapturePanel } from "../capture/capture-panel";
import { ShortcutsPanel } from "../capture/shortcuts-panel";
import { AllCardsWhenAsked } from "../cards/all-cards-when-asked";
import { CardsGallery } from "../cards/cards-gallery";
import { Button, CaptureButton } from "../design/buttons";
import { choice, chosen, sheet, text, textState, useLayout } from "../design/styles";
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
 *  and the side of wider ones, with Capture (in the view's corner on a phone), the sync status, an
 *  account menu and sync's problems. The Overview is in the bar only while Foyer opens on it. */
export function AppShell() {
  const { wide: side } = useLayout();
  const insets = useSafeAreaInsets();
  const [accountShown, setAccountShown] = useState(false);
  const [captureShown, setCaptureShown] = useState(false);
  const [firstScreen] = useFirstScreen();
  const captureButton = (
    <CaptureButton
      label="Capture a task"
      expanded={captureShown}
      onPress={() => setCaptureShown(!captureShown)}
    />
  );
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
      {side ? captureButton : null}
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
        {side ? null : <View style={styles.inCorner}>{captureButton}</View>}
        {accountShown ? <AccountPanel alongSide={side} /> : null}
        {CardsGallery ? <CardsGallery /> : null}
      </View>
      {side ? null : bar}
      {AllCardsWhenAsked ? <AllCardsWhenAsked /> : null}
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
    width: sizes.touchTarget * 3,
    flexDirection: "column",
    justifyContent: "flex-start",
    gap: spacing.extraSmall,
    padding: spacing.small,
    borderRightColor: colours.rule,
    borderRightWidth: lines.hairline,
  },
  bottomBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    alignItems: "center",
    columnGap: spacing.extraSmall,
    paddingHorizontal: spacing.small,
    paddingBottom: spacing.extraSmall,
    borderTopColor: colours.rule,
    borderTopWidth: lines.hairline,
  },
  sideEnd: { marginTop: "auto", gap: spacing.small },
  bottomEnd: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
  },
  destination: { ...choice, borderRadius: radii.sticker },
  focused: chosen,
  label: text.message,
  focusedLabel: textState.chosen,
  line: text.detail,
  panel: {
    ...sheet,
    position: "absolute",
    bottom: spacing.small,
    gap: spacing.small,
    padding: spacing.medium,
  },
  inCorner: { position: "absolute", right: spacing.large, bottom: spacing.large },
  panelLeft: { left: spacing.medium },
  panelRight: { right: spacing.medium },
  problems: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
    paddingVertical: spacing.small,
    borderBottomColor: colours.rule,
    borderBottomWidth: lines.hairline,
  },
  problem: { ...text.detail, ...textState.alert },
});
