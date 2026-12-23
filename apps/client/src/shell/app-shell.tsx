import { usePathname } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { type ReactNode, type Ref, useMemo, useState } from "react";
import {
  Animated,
  type HostInstance,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WhyConnectingFailed } from "../calendar/google-calendar-views";
import { CaptureSheet } from "../capture/capture-sheet";
import { CaptureLandings } from "../capture/landings";
import { SyncForChecks } from "../cards/account";
import { AllCards } from "../cards/all-cards";
import { Card } from "../cards/card";
import type { Place } from "../cards/card-contents";
import { cardPlaces, spacesWithCards } from "../cards/card-order";
import { CardsGallery } from "../cards/cards-gallery";
import { CarriesToSpaces } from "../cards/space-tray";
import { Button } from "../design/buttons";
import { clipped, text, textState, useLayout } from "../design/styles";
import { colours, lines, spacing } from "../design/tokens";
import { CapturedNote } from "../notebook/captured-note";
import { NotebookLayer } from "../notebook/notebook-layer";
import { OpenedPictureLayer } from "../page/opened-picture";
import { holdsDocument } from "../tasks/document";
import { ItemDocument, layerLabel } from "../tasks/item-document";
import { TypingStripLayer, TypingStrips, TypingStripsContext } from "../text/typing-strip";
import {
  CaptureInCorner,
  type CapturePlace,
  CapturePlaceContext,
  type CaptureStart,
  type CaptureStarts,
  type CornerHolds,
  useCaptureCorner,
  useCapturePlace,
  useCaptureStart,
  useCornerHeld,
} from "./capture-place";
import type { CardWay } from "./card-frames";
import { CardHomesContext } from "./card-home";
import { CardsHandleContext } from "./cards-handle";
import { useCardsMove } from "./cards-move";
import { useHousehold } from "./household";
import { ViewSettledContext } from "./in-front";
import { inertOnWeb } from "./inert";
import { CoveredByLayers, LayersInFront, LayersProvider, useTouchesHeard } from "./layers";
import { usePlaceKeys } from "./place-keys";
import { PlaceSwipeProvider, usePlaceSwipe } from "./place-swipe";
import { placeAt, placeHref } from "./places";
import { SheetLayer, SheetsAway } from "./sheets";
import { ThrowWhenAsked } from "./throw-when-asked";
import { OffersUndo, UndoForChecks } from "./undo-message";
import { ViewBoundary } from "./view-boundary";

/** The frame around Foyer's views: the view in front, with its layers, Capture, what sync has to say,
 *  the tray of spaces that rows are carried to, Undo and sheets over it, and all the cards, which
 *  its title takes it out to and which open the view of the card tapped. */
export function AppShell() {
  const insets = useSafeAreaInsets();
  const inFront = placeAt(usePathname()) ?? { kind: "calendar" };
  const { corner, starts, openedFrom, ...capture } = useCapturePlace();
  const { wide } = useLayout();
  const { member, state } = useHousehold();
  const cards = useCardsMove(inFront);
  const { stage, looks } = cards;
  const { spaces, budget } = state;
  const withCards = useMemo(() => spacesWithCards({ spaces, budget }), [spaces, budget]);
  const places = useMemo(() => cardPlaces(member.id, withCards), [member.id, withCards]);
  usePlaceKeys(places, cards.handle.jumpTo);
  const swipe = usePlaceSwipe({
    inFront,
    places,
    spaces: withCards,
    idle: stage.at === "view",
    size: cards.size,
    wide,
  });
  const moving = stage.at !== "view";
  const touchable = stage.at === "view" || stage.at === "pulled";
  const [strips] = useState(() => new TypingStrips());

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
        <TabTrigger name="budget" href="/budget" />
        <TabTrigger name="spaces" href="/spaces/[spaceId]" />
      </TabList>
      {moving ? (
        <Animated.View
          style={[StyleSheet.absoluteFill, looks.allCards]}
          pointerEvents={stage.at === "shown" ? "auto" : "none"}
        >
          <AllCards
            from={stage.from}
            hidden={cards.hidden}
            arrival={looks.arrival}
            settled={cards.settled}
            heldRow={cards.heldRow}
            onFromCard={cards.setFromCard}
            onOpen={cards.open}
            onOpenArchived={cards.openArchived}
            onClose={cards.close}
          />
        </Animated.View>
      ) : null}
      <CaptureLandings>
        <TypingStripsContext value={strips}>
          <LayersProvider inFront={placeHref(inFront)}>
            <Animated.View
              style={moving ? looks.view : StyleSheet.absoluteFill}
              pointerEvents={touchable ? "auto" : "none"}
              aria-hidden={stage.at === "shown"}
              {...inertOnWeb(!touchable)}
            >
              <Paper
                paperRef={cards.paper}
                style={[
                  styles.fill,
                  styles.paper,
                  {
                    paddingTop: insets.top,
                    paddingBottom: insets.bottom,
                    paddingLeft: insets.left,
                    paddingRight: insets.right,
                  },
                ]}
              >
                <ViewSettledContext value={touchable}>
                  <CardsHandleContext value={cards.handle}>
                    <PlaceSwipeProvider value={swipe}>
                      <CardHomesContext value={cards.homes}>
                        <CapturePlaceContext value={capture}>
                          <SheetsAway away={moving}>
                            <OffersUndo>
                              <CarriesToSpaces>
                                {capture.shown ? (
                                  <StartedCapture
                                    starts={starts}
                                    openedFrom={openedFrom}
                                    onClose={capture.toggle}
                                  />
                                ) : null}
                                <WhyFrozen />
                                <Problems />
                                <WhyConnectingFailed />
                                <CoveredByLayers>
                                  <ViewBoundary>
                                    <TabSlot style={styles.fill} />
                                    {ThrowWhenAsked ? <ThrowWhenAsked /> : null}
                                  </ViewBoundary>
                                </CoveredByLayers>
                                <CaptureCorner corner={corner} capture={capture} />
                                <LayersInFront
                                  content={(opened) =>
                                    opened.kind === "item" ? (
                                      <ItemDocument itemId={opened.itemId} waits={opened.waits} />
                                    ) : opened.kind === "note" ? (
                                      <CapturedNote
                                        spaceId={opened.spaceId}
                                        noteId={opened.noteId}
                                      />
                                    ) : (
                                      <NotebookLayer
                                        spaceId={opened.spaceId}
                                        noteId={opened.noteId}
                                      />
                                    )
                                  }
                                  label={(opened) => layerLabel(opened, state)}
                                  document={(opened) => holdsDocument(opened, state)}
                                />
                              </CarriesToSpaces>
                              {UndoForChecks ? <UndoForChecks /> : null}
                              {CardsGallery ? <CardsGallery /> : null}
                              {__DEV__ ? <SyncForChecks /> : null}
                            </OffersUndo>
                          </SheetsAway>
                        </CapturePlaceContext>
                      </CardHomesContext>
                    </PlaceSwipeProvider>
                  </CardsHandleContext>
                </ViewSettledContext>
              </Paper>
            </Animated.View>
          </LayersProvider>
          {cards.flying ? (
            <FlyingCard
              place={cards.flying.place}
              way={cards.flying.way}
              progress={cards.progress}
            />
          ) : null}
          {moving && stage.at !== "shown" && cards.catcher ? (
            <View style={StyleSheet.absoluteFill} {...cards.catcher} />
          ) : null}
          <TypingStripLayer strips={strips} />
        </TypingStripsContext>
        <SheetLayer />
        <OpenedPictureLayer />
      </CaptureLandings>
    </Tabs>
  );
}

function Paper({
  paperRef,
  style,
  children,
}: {
  paperRef: Ref<HostInstance>;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <View ref={paperRef} style={style} {...useTouchesHeard()}>
      {children}
    </View>
  );
}

function FlyingCard({
  place,
  way,
  progress,
}: {
  place: Place;
  way: CardWay;
  progress: Animated.Value;
}) {
  const along = (values: readonly number[]) =>
    progress.interpolate({ inputRange: way.at, outputRange: [...values], extrapolate: "clamp" });
  return (
    <Animated.View
      aria-hidden
      pointerEvents="none"
      style={[
        styles.flying,
        {
          width: way.width,
          opacity: along(way.opacity),
          transform: [
            { translateX: along(way.x) },
            { translateY: along(way.y) },
            {
              rotate: progress.interpolate({
                inputRange: way.at,
                outputRange: way.turn.map((turn) => `${turn}deg`),
                extrapolate: "clamp",
              }),
            },
            { scale: along(way.scale) },
          ],
        },
      ]}
    >
      <Card place={place} width={way.width} />
    </Animated.View>
  );
}

function WhyFrozen() {
  const { whyFrozen } = useHousehold().state;
  return whyFrozen === null ? null : (
    <View role="status" style={styles.problems}>
      <Text style={[styles.fill, text.detail]}>{whyFrozen}</Text>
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
  frame: { flex: 1, ...clipped, backgroundColor: colours.surface },
  fill: { flex: 1 },
  paper: { backgroundColor: colours.surface },
  hidden: { display: "none" },
  inCorner: { position: "absolute" },
  flying: { position: "absolute", top: 0, left: 0 },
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

function StartedCapture({
  starts,
  openedFrom,
  onClose,
}: {
  starts: CaptureStarts;
  openedFrom: CaptureStart | null;
  onClose: () => void;
}) {
  const start = useCaptureStart(starts);
  return <CaptureSheet start={openedFrom ?? start} onClose={onClose} />;
}

function CaptureCorner({ corner, capture }: { corner: CornerHolds; capture: CapturePlace }) {
  const place = useCaptureCorner();
  if (useCornerHeld(corner)) return null;
  return (
    <View style={[styles.inCorner, place]}>
      <CaptureInCorner capture={capture} />
    </View>
  );
}
