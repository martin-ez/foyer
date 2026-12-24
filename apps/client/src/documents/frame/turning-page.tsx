import { type ReactNode, type RefObject, use, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { PictureButton } from "../design/button";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { MovedView } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { Picture } from "../design/picture";
import type { Turning } from "../design/turning";
import { inertWhen, scrollsDown, sidesClipped } from "../design/views";
import { Words } from "../design/words";
import { Page, PlaceTitle } from "./paper-page";
import { emptyParts, PagePartsContext, useFading } from "./parts";

/** One of the sheets a page turns between, such as a month: its title, and what's beside that. Their
 *  ids sort as the sheets do. */
export type Sheet = { id: string; name: string; beside?: string | undefined };

/** The page of a place that turns to the side, as a month does into the next one. The title goes
 *  with what's on the page, while the paint and the bar stay. */
export function TurningPage({
  seed,
  hue,
  at,
  sheets,
  turning,
  buttons,
  over,
  underTitle = 0,
  isWhole = false,
  isStill = false,
  children,
}: {
  seed: string;
  hue: Hue;
  /** Which of the sheets is shown. */
  at: string;
  /** The sheets drawn, in order. */
  sheets: readonly Sheet[];
  turning: Turning;
  buttons: ReactNode;
  /** What stays over the sheets while they turn, such as something someone holds. */
  over?: ReactNode;
  /** How much room there is under the title for something that lies `over` the sheets. */
  underTitle?: number;
  /** Whether its sheets are as wide as its column. */
  isWhole?: boolean;
  /** Whether its sheets are as tall as the screen, for what's on them to scroll by itself. */
  isStill?: boolean;
  children: (id: string, isShown: boolean) => ReactNode;
}) {
  const shown = sheets.find(({ id }) => id === at);
  const paint = { seed, hue };
  return (
    <Page
      name={shown?.name ?? ""}
      paint={paint}
      behind={<PlacePaint {...paint} />}
      end={buttons}
      isWhole={isWhole}
      isStill={isStill}
    >
      <Sheets
        turning={turning}
        ids={sheets.map(({ id }) => id)}
        at={at}
        over={over}
        isStill={isStill}
      >
        {(id, isShown) => {
          const { name = "", beside } = sheets.find((sheet) => sheet.id === id) ?? {};
          return (
            <>
              <PlaceTitle name={name} beside={beside} />
              {underTitle > 0 ? <View style={{ height: underTitle }} /> : null}
              <Rest isStill={isStill}>{children(id, isShown)}</Rest>
            </>
          );
        }}
      </Sheets>
    </Page>
  );
}

/** What turns to the side: the sheet `at` that's shown, and those beside it, which `children` draws.
 *  Sheets that aren't `isStill` are as tall as what's on them, and scroll with the page. */
export function Sheets({
  turning,
  ids,
  at,
  over,
  isStill = false,
  children,
}: {
  turning: Turning;
  /** The sheets drawn, in order. */
  ids: readonly string[];
  at: string;
  over?: ReactNode;
  isStill?: boolean;
  children: (id: string, isShown: boolean) => ReactNode;
}) {
  const styles = useStyles();
  const grows = isStill ? styles.still : styles.window;
  return (
    <View
      ref={turning.view as RefObject<never>}
      {...turning.swipes}
      style={[grows, sidesClipped, scrollsDown]}
    >
      <MovedView motion={turning.shift.motion} look={turning.shift.look} style={grows}>
        {ids.map((id) => (
          <View
            key={id}
            {...inertWhen(id !== at)}
            aria-hidden={id !== at}
            style={[
              grows,
              id !== at && [StyleSheet.absoluteFill, id < at ? styles.before : styles.after],
            ]}
          >
            <SheetParts isShown={id === at}>{children(id, id === at)}</SheetParts>
          </View>
        ))}
      </MovedView>
      {over}
    </View>
  );
}

function SheetParts({ isShown, children }: { isShown: boolean; children: ReactNode }) {
  const ofPage = use(PagePartsContext);
  const { inSight } = ofPage;
  const own = useMemo(() => ({ ...emptyParts(), inSight }), [inSight]);
  return <PagePartsContext value={isShown ? ofPage : own}>{children}</PagePartsContext>;
}

function Rest({ isStill, children }: { isStill: boolean; children: ReactNode }) {
  const fading = useFading();
  const styles = useStyles();
  return (
    <View ref={fading} style={isStill ? styles.still : styles.window}>
      {children}
    </View>
  );
}

/** The buttons in the bar of a page that turns: back to today, once it isn't shown, and to the one
 *  before and the one after. */
export function TurnButtons({
  before,
  after,
  onTurn,
  onToday,
  isSnug = false,
}: {
  before: string;
  after: string;
  onTurn: (by: number) => void;
  /** Goes to today, or null while it's shown. */
  onToday: (() => void) | null;
  /** Whether there's only room for a picture of today. */
  isSnug?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.buttons}>
      {onToday && isSnug ? (
        <PictureButton label="Today" onPress={onToday} style={styles.arrow}>
          <Picture icon="today" size={20} />
        </PictureButton>
      ) : onToday ? (
        <Pressable role="button" onPress={onToday} style={styles.today}>
          <Words kind="button">Today</Words>
        </Pressable>
      ) : null}
      <PictureButton label={before} onPress={() => onTurn(-1)} style={styles.arrow}>
        <Picture icon="back" size={20} line="strong" />
      </PictureButton>
      <PictureButton
        label={after}
        onPress={() => onTurn(1)}
        style={[styles.arrow, styles.lastArrow]}
      >
        <Picture icon="next" size={20} line="strong" />
      </PictureButton>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  window: { flexGrow: 1 },
  still: { flex: 1, minHeight: 0 },
  before: { left: "-100%", right: "100%" },
  after: { left: "100%", right: "-100%" },
  buttons: { flexDirection: "row", alignItems: "center", marginRight: grow(-4) },
  today: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.beside },
  arrow: { minWidth: grow(40) },
  lastArrow: { marginLeft: grow(-4) },
}));
