import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BackendStatus } from "../backend/backend-status";
import { needsReconnecting } from "../calendar/google-calendar";
import { GoogleCalendarEntry } from "../calendar/google-calendar-views";
import { ShortcutsPanel } from "../capture/shortcuts-panel";
import { Button } from "../design/buttons";
import { sheet, text, unseen } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import { SignedInAs } from "../session/session-screens";
import { useHousehold } from "../shell/household";
import type { SyncStatus } from "../sync/household-sync";
import { UsagePanel } from "../usage/usage-panel";

const statusLines: Record<SyncStatus, string> = {
  connecting: "Connecting…",
  "catching-up": "Catching up…",
  "up-to-date": "Up to date",
  frozen: "Only to read for now",
  offline: "Offline. Changes are sent once it's back.",
  "signed-out": "Signed out",
  "another-member": "Someone else signed in. Opening Foyer as them…",
};

function describeSync({ status, unsaved }: { status: SyncStatus; unsaved: number }): string {
  return unsaved > 0 ? `${statusLines[status]} · ${unsaved} not saved yet` : statusLines[status];
}

/** How this device stands with the household, in an element named `sync-status` that iPad flows
 *  wait on, since only all the cards show it. Load it only in development builds. */
export function SyncForChecks() {
  const { state } = useHousehold();
  if (Platform.OS === "web") return null;
  return (
    <Text testID="sync-status" numberOfLines={1} style={styles.forChecks}>
      {describeSync(state)}
    </Text>
  );
}

/** The signed-in member's chip, which opens their account's menu, and beside it how this device
 *  stands with the household. The chip is marked while Google Calendar needs reconnecting, which
 *  only the menu asks. */
export function Account({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { member, state } = useHousehold();
  const reconnect = needsReconnecting(state.googleConnection);
  return (
    <View style={styles.account}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={reconnect ? "Account, Google Calendar needs reconnecting" : "Account"}
        aria-expanded={open}
        onPress={onToggle}
        style={styles.chip}
      >
        <Chip memberId={member.id} members={state.members} inTitle marked={reconnect} />
      </Pressable>
      <Text style={styles.status}>{describeSync(state)}</Text>
    </View>
  );
}

/** The account's menu: who is signed in, with signing out, who is in the household, their Google
 *  Calendar, the backend's status, how much of the free plan Foyer uses, and the Shortcuts that
 *  capture into Foyer. */
export function AccountMenu() {
  const { member, state, signOut } = useHousehold();
  const [usageShown, setUsageShown] = useState(false);
  const [shortcutsShown, setShortcutsShown] = useState(false);
  return (
    <View style={styles.menu} role="dialog" aria-label="Account">
      <ScrollView contentContainerStyle={styles.entries}>
        <SignedInAs member={member} unsaved={state.unsaved} onSignOut={signOut} />
        <HouseholdMembers members={state.members} />
        <GoogleCalendarEntry />
        <BackendStatus />
        <View style={styles.buttons}>
          <Button
            title={usageShown ? "Hide usage" : "Usage"}
            onPress={() => setUsageShown(!usageShown)}
          />
          <Button
            title={shortcutsShown ? "Hide Shortcuts" : "Shortcuts"}
            onPress={() => setShortcutsShown(!shortcutsShown)}
          />
        </View>
        {usageShown ? <UsagePanel /> : null}
        {shortcutsShown ? <ShortcutsPanel /> : null}
      </ScrollView>
    </View>
  );
}

function HouseholdMembers({ members }: { members: readonly { id: string; name: string }[] }) {
  return (
    <View style={styles.household} accessibilityRole="list" accessibilityLabel="Household">
      <Text style={styles.status}>Household:</Text>
      {members.map((person) => (
        <View key={person.id} role="listitem" style={styles.member}>
          <Chip memberId={person.id} members={members} />
          <Text style={styles.status}>{person.name}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  forChecks: { ...unseen, position: "absolute", left: 0, right: 0, top: 0, height: 2 },
  account: { flexDirection: "row", alignItems: "center", gap: spacing.small, flexShrink: 1 },
  chip: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  status: { ...text.detail, flexShrink: 1 },
  menu: { ...sheet, maxWidth: sizes.panel, maxHeight: "100%", flexShrink: 1 },
  entries: { gap: spacing.small, padding: spacing.medium },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
  household: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  member: { flexDirection: "row", alignItems: "center", gap: spacing.extraSmall },
});
