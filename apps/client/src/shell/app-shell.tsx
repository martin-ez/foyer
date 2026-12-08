import { usePathname } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaptureSheet } from "../capture/capture-sheet";
import { SyncForChecks } from "../cards/account";
import { AllCards } from "../cards/all-cards";
import { CardsGallery } from "../cards/cards-gallery";
import { CarriesToSpaces } from "../cards/space-tray";
import { Button } from "../design/buttons";
import { text, textState, useLayout } from "../design/styles";
import { colours, lines, sizes, spacing } from "../design/tokens";
import { CaptureInCorner, CapturePlaceContext, useCapturePlace } from "./capture-place";
import { CardsHandleContext } from "./cards-handle";
import { useCardsMove } from "./cards-move";
import { useHousehold } from "./household";
import { placeAt } from "./places";
import { SheetLayer, SheetsAway } from "./sheets";
import { ThrowWhenAsked } from "./throw-when-asked";
import { OffersUndo, UndoForChecks } from "./undo-message";
import { ViewBoundary } from "./view-boundary";

/** The frame around Foyer's views: the view in front, with Capture, sync's problems, the tray of
 *  spaces that rows are carried to, Undo and sheets over it, and all the cards, which its title shrinks it into and which grow into the view
 *  of the card tapped. Each view has its own address and keeps its state while hidden. */
export function AppShell() {
  const insets = useSafeAreaInsets();
  const inFront = placeAt(usePathname()) ?? { kind: "calendar" };
  const { cornerHeld, ...capture } = useCapturePlace();
  const { wide } = useLayout();
  const cards = useCardsMove(inFront);
  const { stage, looks } = cards;
  const moving = stage.at !== "view";

  return (
    <Tabs
      options={{ backBehavior: "history" }}
      style={styles.frame}
      onLayout={({ nativeEvent }) =>
        cards.setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
      }
    >
      <TabList style={styles.hidden}>
        <TabTrigger name="calendar" href="/calendar" />
        <TabTrigger name="inbox" href="/inbox" />
        <TabTrigger name="spaces" href="/spaces/[spaceId]" />
      </TabList>
      {moving ? (
        <Animated.View
          style={[StyleSheet.absoluteFill, looks.allCards]}
          pointerEvents={stage.at === "shown" ? "auto" : "none"}
        >
          <AllCards
            from={stage.from}
            onFromCard={cards.setFromCard}
            onOpen={cards.open}
            onOpenArchived={cards.openArchived}
            onClose={cards.close}
          />
        </Animated.View>
      ) : null}
      <Animated.View
        style={moving ? looks.view : StyleSheet.absoluteFill}
        pointerEvents={stage.at === "view" || stage.at === "pulled" ? "auto" : "none"}
        aria-hidden={stage.at === "shown"}
      >
        <View
          style={[
            moving ? looks.inside : styles.fill,
            styles.paper,
            {
              paddingTop: insets.top,
              paddingBottom: insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          <CardsHandleContext value={cards.handle}>
            <CapturePlaceContext value={capture}>
              <SheetsAway away={moving}>
                <OffersUndo>
                  <CarriesToSpaces>
                    {capture.shown ? <CaptureSheet onClose={capture.toggle} /> : null}
                    <Problems />
                    <ViewBoundary>
                      <TabSlot style={styles.fill} />
                      {ThrowWhenAsked ? <ThrowWhenAsked /> : null}
                    </ViewBoundary>
                    {cornerHeld ? null : (
                      <View style={[styles.inCorner, sizes.captureCorner[wide ? "wide" : "phone"]]}>
                        <CaptureInCorner capture={capture} />
                      </View>
                    )}
                  </CarriesToSpaces>
                  {UndoForChecks ? <UndoForChecks /> : null}
                  {CardsGallery ? <CardsGallery /> : null}
                  {__DEV__ ? <SyncForChecks /> : null}
                </OffersUndo>
              </SheetsAway>
            </CapturePlaceContext>
          </CardsHandleContext>
        </View>
      </Animated.View>
      <SheetLayer />
    </Tabs>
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
  frame: { flex: 1, backgroundColor: colours.surface },
  fill: { flex: 1 },
  paper: { backgroundColor: colours.surface },
  hidden: { display: "none" },
  inCorner: { position: "absolute" },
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
