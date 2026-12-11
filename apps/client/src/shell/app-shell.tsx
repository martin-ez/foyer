import { usePathname } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import type { ReactNode } from "react";
import { Animated, type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CaptureSheet } from "../capture/capture-sheet";
import { SyncForChecks } from "../cards/account";
import { AllCards } from "../cards/all-cards";
import { CardsGallery } from "../cards/cards-gallery";
import { CarriesToSpaces } from "../cards/space-tray";
import { Button } from "../design/buttons";
import { text, textState, useLayout } from "../design/styles";
import { colours, lines, sizes, spacing } from "../design/tokens";
import { NotebookLayer } from "../notebook/notebook-layer";
import { ItemPage, layerLabel } from "../tasks/item-page";
import { CaptureInCorner, CapturePlaceContext, useCapturePlace } from "./capture-place";
import { CardsHandleContext } from "./cards-handle";
import { useCardsMove } from "./cards-move";
import { useHousehold } from "./household";
import { inertOnWeb } from "./inert";
import { CoveredByLayers, LayersInFront, LayersProvider, useTouchesHeard } from "./layers";
import { placeAt, placeHref } from "./places";
import { SheetLayer, SheetsAway } from "./sheets";
import { ThrowWhenAsked } from "./throw-when-asked";
import { OffersUndo, UndoForChecks } from "./undo-message";
import { ViewBoundary } from "./view-boundary";

/** The frame around Foyer's views: the view in front, with its layers, Capture, sync's problems,
 *  the tray of spaces that rows are carried to, Undo and sheets over it, and all the cards, which
 *  its title shrinks into and which grow into the view of the card tapped. */
export function AppShell() {
  const insets = useSafeAreaInsets();
  const inFront = placeAt(usePathname()) ?? { kind: "calendar" };
  const { cornerHeld, start, ...capture } = useCapturePlace();
  const { device } = useLayout();
  const { state } = useHousehold();
  const cards = useCardsMove(inFront);
  const { stage, looks } = cards;
  const moving = stage.at !== "view";
  const touchable = stage.at === "view" || stage.at === "pulled";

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
      <LayersProvider inFront={placeHref(inFront)}>
        <Animated.View
          style={moving ? looks.view : StyleSheet.absoluteFill}
          pointerEvents={touchable ? "auto" : "none"}
          aria-hidden={stage.at === "shown"}
          {...inertOnWeb(!touchable)}
        >
          <Paper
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
                      {capture.shown ? (
                        <CaptureSheet start={start} onClose={capture.toggle} />
                      ) : null}
                      <Problems />
                      <CoveredByLayers>
                        <ViewBoundary>
                          <TabSlot style={styles.fill} />
                          {ThrowWhenAsked ? <ThrowWhenAsked /> : null}
                        </ViewBoundary>
                      </CoveredByLayers>
                      {cornerHeld ? null : (
                        <View style={[styles.inCorner, sizes.captureCorner[device]]}>
                          <CaptureInCorner capture={capture} />
                        </View>
                      )}
                      <LayersInFront
                        content={(opened) =>
                          opened.kind === "item" ? (
                            <ItemPage itemId={opened.itemId} />
                          ) : (
                            <NotebookLayer spaceId={opened.spaceId} noteId={opened.noteId} />
                          )
                        }
                        label={(opened) => layerLabel(opened, state)}
                      />
                    </CarriesToSpaces>
                    {UndoForChecks ? <UndoForChecks /> : null}
                    {CardsGallery ? <CardsGallery /> : null}
                    {__DEV__ ? <SyncForChecks /> : null}
                  </OffersUndo>
                </SheetsAway>
              </CapturePlaceContext>
            </CardsHandleContext>
          </Paper>
        </Animated.View>
      </LayersProvider>
      {moving && stage.at !== "shown" && cards.catcher ? (
        <View style={StyleSheet.absoluteFill} {...cards.catcher} />
      ) : null}
      <SheetLayer />
    </Tabs>
  );
}

function Paper({ style, children }: { style: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <View style={style} {...useTouchesHeard()}>
      {children}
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
  frame: { flex: 1, overflow: "hidden", backgroundColor: colours.surface },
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
