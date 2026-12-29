import { type ReactNode, use, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { PictureButton } from "../design/button";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { elementOf, MovedView } from "../design/moved-view";
import { PlacePaint } from "../design/paint";
import { Picture } from "../design/picture";
import type { Turning } from "../design/turning";
import { clipped, inertWhen, scrollsDown, sidesClipped } from "../design/views";
import { Words } from "../design/words";
import { Page, PlaceTitle } from "./paper-page";
import { emptyParts, PagePartsContext, useFading } from "./parts";
import { type OpensAt, type SheetsApart, useSheetsApart } from "./sheets-apart";

/** One of the sheets a page turns between, such as a month: its title, and what's beside that. */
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
  opensAt,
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
  /** How far down the page each sheet opens, in points, when they don't all lie as far down as the
   *  page is. */
  opensAt?: OpensAt;
  children: (id: string, isShown: boolean) => ReactNode;
}) {
  const shown = sheets.find(({ id }) => id === at);
  const ids = sheets.map(({ id }) => id);
  const apart = useSheetsApart(turning, { at, ids, opensAt });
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
      <Sheets turning={turning} ids={ids} at={at} over={over} isStill={isStill} apart={apart}>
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

type SheetsProps = {
  turning: Turning;
  /** The sheets drawn, in order. */
  ids: readonly string[];
  at: string;
  isStill?: boolean;
  /** What each of them needs to keep a place of its own down the page. */
  apart?: SheetsApart | null;
  children: (id: string, isShown: boolean) => ReactNode;
};

/** What turns to the side: the sheet `at` that's shown, and those beside it, which `children` draws.
 *  Sheets that aren't `isStill` are as tall as what's on them, and scroll with the page. */
export function Sheets({ over, ...sheets }: SheetsProps & { over?: ReactNode }) {
  const { turning, isStill = false, apart } = sheets;
  const styles = useStyles();
  return (
    <Swiped turning={turning} isStill={isStill}>
      {apart ? (
        <View ref={apart.over} style={styles.over}>
          {over}
        </View>
      ) : null}
      <SheetsInRow {...sheets} />
      {apart ? null : over}
    </Swiped>
  );
}

/** What a swipe moves something on, with what stays there as it moves. */
export function Swiped({
  turning: { follow, swipes },
  isStill = false,
  children,
}: {
  turning: Pick<Turning, "follow" | "swipes">;
  isStill?: boolean;
  children: ReactNode;
}) {
  const styles = useStyles();
  const grows = isStill ? styles.still : styles.window;
  return (
    <View ref={follow} {...swipes} style={[grows, sidesClipped, scrollsDown]}>
      {children}
    </View>
  );
}

/** The sheets of `Sheets` alone, for a page that has more in what's swiped. */
export function SheetsInRow({
  turning,
  ids,
  at,
  isStill = false,
  apart = null,
  children,
}: SheetsProps) {
  const styles = useStyles();
  const grows = isStill ? styles.still : styles.window;
  const shownAt = ids.indexOf(at);
  return (
    <MovedView motion={turning.shift.motion} look={turning.shift.look} style={grows}>
      {ids.map((id, index) => {
        const isShown = id === at;
        const sheet = <SheetParts isShown={isShown}>{children(id, isShown)}</SheetParts>;
        return (
          <View
            key={id}
            {...inertWhen(!isShown)}
            aria-hidden={!isShown}
            style={[
              grows,
              !isShown && [
                StyleSheet.absoluteFill,
                index < shownAt ? styles.before : styles.after,
                apart && [styles.wholePage, clipped],
              ],
            ]}
          >
            {apart ? (
              <View
                ref={(view) => {
                  if (view) apart.sheets.set(id, elementOf(view));
                  else apart.sheets.delete(id);
                }}
                style={isShown && grows}
              >
                {sheet}
              </View>
            ) : (
              sheet
            )}
          </View>
        );
      })}
    </MovedView>
  );
}

function SheetParts({ isShown, children }: { isShown: boolean; children: ReactNode }) {
  const ofPage = use(PagePartsContext);
  const { inSight } = ofPage;
  const own = useMemo(() => ({ ...emptyParts(), inSight }), [inSight]);
  return <PagePartsContext value={isShown ? ofPage : own}>{children}</PagePartsContext>;
}

/** What's on a page under its title, which fades in as the page opens. */
export function Rest({ isStill, children }: { isStill: boolean; children: ReactNode }) {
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

const useStyles = stylesFrom(({ edges, grow, sizes, spacing }) => ({
  window: { flexGrow: 1 },
  still: { flex: 1, minHeight: 0 },
  before: { left: "-100%", right: "100%" },
  after: { left: "100%", right: "-100%" },
  wholePage: {
    top: -(edges.top + sizes.bar + sizes.underBar),
    paddingTop: edges.top + sizes.bar + sizes.underBar,
    bottom: -(edges.bottom + spacing.pageEnd),
  },
  over: { ...StyleSheet.absoluteFill, zIndex: 1, pointerEvents: "box-none" },
  buttons: { flexDirection: "row", alignItems: "center", marginRight: grow(-4) },
  today: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.beside },
  arrow: { minWidth: grow(40) },
  lastArrow: { marginLeft: grow(-4) },
}));
