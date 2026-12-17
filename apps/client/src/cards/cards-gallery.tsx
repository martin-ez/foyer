import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type ReactNode, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { RoundButton } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { cards, colours, spacing } from "../design/tokens";
import { handleDevLink } from "../shell/dev-links";
import { useHousehold } from "../shell/household";
import { setTestHooks } from "../shell/test-hooks";
import { TitleRow } from "../shell/title-row";
import { Card, type CardState } from "./card";
import type { Place } from "./card-contents";

/** Draws nothing until a check calls `foyerTest.showCards()`, or the iPad follows
 *  `foyer://dev/cards`, then lays each place's card, and a card in each state, over the open view.
 *  Put it beside the open view. Null in production builds, which leave it out. */
export const CardsGallery = __DEV__ ? Gallery : null;

function Gallery() {
  const [shown, setShown] = useState(false);
  useEffect(() => setTestHooks({ showCards: () => setShown(true) }), []);
  useEffect(() => handleDevLink("cards", () => setShown(true)), []);
  return shown ? <EveryCard onClose={() => setShown(false)} /> : null;
}

function EveryCard({ onClose }: { onClose: () => void }) {
  const { state } = useHousehold();
  const { margin } = useLayout();
  const [lifted, setLifted] = useState<string | null>(null);
  const [risen, setRisen] = useState(0);
  const spaces = state.spaces.filter(({ kind }) => kind !== SpaceKind.INBOX);
  const places: { key: string; place: Place }[] = [
    { key: "calendar", place: { kind: "calendar" } },
    { key: "inbox", place: { kind: "inbox" } },
    ...(state.budget
      ? [{ key: "budget", place: { kind: "space", spaceId: state.budget.id } as const }]
      : []),
    ...spaces.map(({ id }) => ({ key: id, place: { kind: "space", spaceId: id } as const })),
  ];
  const faceState = (key: string): CardState => (lifted === key ? "lifted" : "front");

  return (
    <View style={styles.over}>
      <TitleRow title="Every card">
        <RoundButton label="Close" picture="close" onPress={onClose} />
      </TitleRow>
      <ScrollView contentContainerStyle={[styles.sections, { padding: margin }]}>
        <Section heading="Faces">
          {places.map(({ key, place }) => (
            <Card
              key={key}
              place={place}
              state={faceState(key)}
              onOpen={() => setLifted(lifted === key ? null : key)}
            />
          ))}
        </Section>
        <Section heading="States">
          <Figure caption="In front">
            <Card place={{ kind: "calendar" }} onOpen={() => {}} />
          </Figure>
          <Figure caption="Beside">
            <Card place={{ kind: "inbox" }} state="beside" onOpen={() => {}} />
          </Figure>
          <Figure caption="Lifted" grows>
            <Card
              place={places.at(-1)?.place ?? { kind: "calendar" }}
              state="lifted"
              onOpen={() => {}}
            />
          </Figure>
          <Figure caption="In the tray">
            <View style={styles.tray}>
              {spaces.slice(0, 3).map(({ id }, index) => (
                <Card
                  key={id}
                  place={{ kind: "space", spaceId: id }}
                  state={index === risen ? "risen" : "tray"}
                  onOpen={() => setRisen(index)}
                />
              ))}
            </View>
          </Figure>
        </Section>
      </ScrollView>
    </View>
  );
}

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={text.label} accessibilityRole="header">
        {heading}
      </Text>
      <View style={styles.cards}>{children}</View>
    </View>
  );
}

function Figure({
  caption,
  grows = false,
  children,
}: {
  caption: string;
  grows?: boolean;
  children: ReactNode;
}) {
  const { device } = useLayout();
  const front = cards.front[device];
  const growth = grows ? (cards.lifted.scale - 1) / 2 : 0;
  const across = front * growth;
  const down = front * cards.tallness * growth;
  return (
    <View style={[styles.figure, { marginHorizontal: across, marginTop: down }]}>
      {children}
      <Text style={[text.detail, { marginTop: down }]}>{caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  over: { ...StyleSheet.absoluteFill, backgroundColor: colours.surface },
  sections: { gap: spacing.extraLarge },
  section: { gap: spacing.large },
  cards: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: spacing.extraLarge,
  },
  figure: { gap: spacing.medium, paddingTop: cards.risen.raise },
  tray: { flexDirection: "row", gap: spacing.large },
});
