import type { Box } from "@foyer/shared";
import {
  memo,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  type TextStyle,
  View,
} from "react-native";
import { PictureButton } from "../design/buttons";
import { useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook, Track } from "../design/moved-look";
import { DashedLines, Hatching, Picture } from "../design/pictures";
import { clipped } from "../design/styles";
import {
  budgetKindColours,
  budgetText,
  colours,
  lines as lineWidths,
  seeThrough,
  textStyle,
  travelPace,
} from "../design/tokens";
import { StruckTitle, useTickInk } from "../tasks/tick-ink";
import { describeAmount } from "./bills";
import {
  type BreakdownLevel,
  type BreakdownPart,
  type BreakdownStep,
  breakdownLevels,
  type Drafted,
  pastEdge,
  stripCuts,
  stripParts,
} from "./breakdown";
import type { BreakdownSteps } from "./breakdown-steps";
import type { BudgetDocument } from "./budget-document";
import { DraftedFigure } from "./drafted-figure";
import { KindSwatch } from "./kind-swatch";
import { formatShare } from "./share";

const look = budgetText.breakdown;
const strip = look.strip;

/** The Budget's monthly breakdown: a strip of the month's income cut into the kinds of money going
 *  out, marked where the income ends, which opens a kind, then a heading, as a strip of its own. A
 *  wide screen adds a line per cut and keeps the strip an opened step came from above it. */
export const Breakdown = memo(function Breakdown({
  document,
  plan,
  currency,
  steps,
  wide,
}: {
  document: BudgetDocument;
  /** The plan a draft's `document` is laid over: the figures it changes show struck through, and
   *  what it takes out is cut in dashes, unshaded. */
  plan?: BudgetDocument;
  currency: string;
  steps: BreakdownSteps;
  wide: boolean;
}) {
  const step = useSyncExternalStore(steps.subscribe, steps.get, steps.get);
  const levels = useMemo(() => breakdownLevels(document, step, plan), [document, step, plan]);
  const [width, setWidth] = useState(0);
  const reduce = useReduceMotion();
  const motion = useMemo(() => new Motion(1), []);
  const before = useRef(levels);
  const [shown, setShown] = useState<Shown>({ step, redraw: null });
  let redraw = shown.redraw;
  if (shown.step !== step) {
    redraw = redrawBetween(before.current, levels);
    setShown({ step, redraw });
  }
  useLayoutEffect(() => {
    before.current = levels;
  });

  useLayoutEffect(() => {
    if (!redraw) return;
    motion.set(0);
    motion.to(1, travelPace(redraw.way, reduce), ({ finished }) => {
      if (finished) setShown((now) => (now.redraw === redraw ? { ...now, redraw: null } : now));
    });
  }, [motion, redraw, reduce]);

  const measure = ({ nativeEvent }: LayoutChangeEvent) => setWidth(nativeEvent.layout.width);
  const opened = levels.at(-1);
  if (width === 0 || !opened) return <View style={styles.breakdown} onLayout={measure} />;

  const parent = levels.at(-2) ?? null;
  const layout = layoutOf(levels.length > 1, wide);
  const openIn =
    (within: readonly BreakdownLevel[]) =>
    (part: BreakdownPart): void => {
      if (part.id !== opened.id) steps.open(stepOf([...within, { id: part.id }]));
    };
  const open = openIn(levels);
  const back = () => steps.open(stepOf(levels.slice(0, -1)));
  const moves = movesOf(redraw, levels, wide, width, reduce);
  const ringed = parent ? cutsOf(parent, width).get(opened.id) : undefined;
  const ringedColour = budgetKindColours[opened.kind ?? "budget"];

  return (
    <View
      style={styles.breakdown}
      onLayout={measure}
      role="group"
      aria-label="The monthly breakdown"
    >
      {parent && wide ? (
        <View style={{ height: strip.height.over }}>
          <Strip
            level={parent}
            width={width}
            height={strip.height.over}
            faded
            ringed={opened.id}
            currency={currency}
            spoken={false}
            onOpen={openIn(levels.slice(0, -1))}
          />
        </View>
      ) : null}
      {parent && wide && ringed ? (
        <MovedView motion={motion} look={moves.around} style={styles.drawnOut}>
          <View style={styles.drawnOutLines}>
            <DashedLines
              width={width}
              height={drawnOutReach}
              lines={[
                [ringed.x, 0, 0, drawnOutReach],
                [ringed.x + ringed.width, 0, width, drawnOutReach],
              ]}
              dash={strip.drawnOut.dash}
              stroke={lineWidths.hairline}
              colour={seeThrough(ringedColour, strip.drawnOut.shading)}
            />
          </View>
        </MovedView>
      ) : null}
      {parent ? (
        <MovedView motion={motion} look={moves.around}>
          <BackRow level={opened} parent={parent} currency={currency} wide={wide} onBack={back} />
        </MovedView>
      ) : null}
      <View style={{ height: layout.main.height }}>
        {moves.under && parent ? (
          <MovedView motion={motion} look={moves.under} style={styles.over}>
            <Strip
              level={parent}
              width={width}
              height={layout.main.height}
              currency={currency}
              spoken={false}
              onOpen={null}
            />
          </MovedView>
        ) : null}
        <MovedView motion={motion} look={moves.main} style={styles.over}>
          <Strip
            level={opened}
            width={width}
            height={layout.main.height}
            currency={currency}
            spoken={!wide}
            spokenOverIncome
            onOpen={open}
          />
        </MovedView>
        {moves.leaving ? (
          <MovedView
            motion={motion}
            look={moves.leaving.look}
            style={[styles.leaving, moves.leaving.box]}
          >
            <Strip
              level={moves.leaving.level}
              width={width}
              height={moves.leaving.box.height}
              currency={currency}
              spoken={false}
              onOpen={null}
            />
          </MovedView>
        ) : null}
      </View>
      {wide ? (
        <MovedView motion={motion} look={moves.around}>
          <Lines level={opened} currency={currency} onOpen={open} />
        </MovedView>
      ) : null}
    </View>
  );
});

type Shown = { step: BreakdownStep | null; redraw: Redraw | null };

type Redraw = { way: "in" | "out"; from: readonly BreakdownLevel[] };

function redrawBetween(
  from: readonly BreakdownLevel[],
  to: readonly BreakdownLevel[],
): Redraw | null {
  if (to.length > 1 && to.length >= from.length) return { way: "in", from };
  if (to.length < from.length) return { way: "out", from };
  return null;
}

function stepOf(levels: readonly Pick<BreakdownLevel, "id">[]): BreakdownStep | null {
  const [, kind, ...headings] = levels;
  if (!kind) return null;
  return {
    kind: kind.id as BreakdownStep["kind"],
    headings: headings.map(({ id }) => id),
  };
}

function layoutOf(opened: boolean, wide: boolean): { main: Lying; above: Lying | null } {
  const { height } = strip;
  if (!wide) {
    const main = { top: opened ? look.back.row + look.apart : 0, height: height.phone };
    return { main, above: null };
  }
  if (!opened) return { main: { top: 0, height: height.wide }, above: null };
  const over = height.over + look.apart + strip.drawnOut.height + look.apart;
  return {
    main: { top: over + look.back.row + look.apart, height: height.opened },
    above: { top: 0, height: height.over },
  };
}

type Lying = { top: number; height: number };

const drawnOutReach = strip.drawnOut.height + look.apart;

function movesOf(
  redraw: Redraw | null,
  levels: readonly BreakdownLevel[],
  wide: boolean,
  width: number,
  reduce: boolean,
): {
  main: MovedLook;
  around: MovedLook;
  under: MovedLook | null;
  leaving: { level: BreakdownLevel; box: Box; look: MovedLook } | null;
} {
  const shown = levels.at(-1);
  const resting = { main: atRest, around: atRest, under: null, leaving: null };
  if (!redraw || !shown) return resting;
  const now = layoutOf(levels.length > 1, wide);
  const mainBox = { x: 0, y: 0, width, height: now.main.height };
  if (redraw.way === "in") {
    const parent = levels.at(-2);
    const cut = parent ? cutsOf(parent, width).get(shown.id) : undefined;
    const from = now.above ?? now.main;
    const start = cut
      ? { x: cut.x, y: from.top - now.main.top, width: cut.width, height: from.height }
      : mainBox;
    return {
      main: reduce ? fadingIn : grown(start, mainBox, growingIn),
      around: fadingIn,
      under: now.above ? null : fadingOut,
      leaving: null,
    };
  }
  const leaving = redraw.from.at(-1);
  if (!leaving) return resting;
  const was = layoutOf(redraw.from.length > 1, wide);
  const box = { x: 0, y: was.main.top - now.main.top, width, height: was.main.height };
  const cut = cutsOf(shown, width).get(leaving.id);
  const end = cut ? { x: cut.x, y: 0, width: cut.width, height: now.main.height } : box;
  return {
    main: fadingIn,
    around: fadingIn,
    under: null,
    leaving: { level: leaving, box, look: reduce ? fadingOut : flown(box, end, fadeOut) },
  };
}

const still = (is: number): Track => ({ at: [0, 1], is: [is, is] });
const atRest: MovedLook = {
  translateX: still(0),
  translateY: still(0),
  scaleX: still(1),
  scaleY: still(1),
  opacity: still(1),
};
const fadeOut: Track = { at: [0, 1], is: [1, 0] };
const fadingIn: MovedLook = { ...atRest, opacity: { at: [0, 1], is: [0, 1] } };
const fadingOut: MovedLook = { ...atRest, opacity: fadeOut };
const growingIn: Track = { at: [0, 0.25, 1], is: [0, 1, 1] };

function grown(from: Box, to: Box, opacity: Track): MovedLook {
  return {
    translateX: { at: [0, 1], is: [middle(from).x - middle(to).x, 0] },
    translateY: { at: [0, 1], is: [middle(from).y - middle(to).y, 0] },
    scaleX: { at: [0, 1], is: [from.width / to.width, 1] },
    scaleY: { at: [0, 1], is: [from.height / to.height, 1] },
    opacity,
  };
}

function flown(from: Box, to: Box, opacity: Track): MovedLook {
  return {
    translateX: { at: [0, 1], is: [0, middle(to).x - middle(from).x] },
    translateY: { at: [0, 1], is: [0, middle(to).y - middle(from).y] },
    scaleX: { at: [0, 1], is: [1, to.width / from.width] },
    scaleY: { at: [0, 1], is: [1, to.height / from.height] },
    opacity,
  };
}

function middle(box: Box) {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function cutsOf(level: BreakdownLevel, width: number): Map<string, { x: number; width: number }> {
  const parts = stripParts(level);
  const { cuts } = stripCuts(
    parts.map(({ amount }) => amount),
    level.whole,
    width,
    strip.gap,
    strip.least,
  );
  return new Map(
    parts.flatMap(({ part }, index) => {
      const cut = cuts[index];
      return cut ? [[part.id, cut] as const] : [];
    }),
  );
}

const Strip = memo(function Strip({
  level,
  width,
  height,
  faded = false,
  ringed,
  currency,
  spoken,
  spokenOverIncome = false,
  onOpen,
}: {
  level: BreakdownLevel;
  width: number;
  height: number;
  faded?: boolean;
  ringed?: string;
  currency: string;
  spoken: boolean;
  spokenOverIncome?: boolean;
  onOpen: ((part: BreakdownPart) => void) | null;
}) {
  const parts = stripParts(level);
  const { cuts, bare } = stripCuts(
    parts.map(({ amount }) => amount),
    level.whole,
    width,
    strip.gap,
    strip.least,
  );
  const goingOut = parts.map(({ amount, out }) => (out ? 0 : amount));
  const over = level.comesIn === null ? null : pastEdge(goingOut, cuts, level.comesIn);
  const oneKind = level.kind !== null;
  return (
    <View style={[styles.strip, { width, height }]}>
      <View style={styles.cuts} aria-hidden={!spoken}>
        {parts.map(({ part, out }, index) => {
          const cut = cuts[index];
          if (!cut) return null;
          const tone = out
            ? "out"
            : faded && part.id !== ringed
              ? "faded"
              : oneKind && index % 2
                ? "light"
                : "strong";
          const said = spoken ? spokenPart(part, level, currency) : undefined;
          const shading = (
            <Cut
              key="shading"
              kind={part.kind}
              seed={part.id}
              width={cut.width}
              height={height}
              tone={tone}
            />
          );
          const at = { left: cut.x, width: cut.width, height };
          return part.opens && onOpen ? (
            <Pressable
              key={part.id}
              role="button"
              aria-label={said ? `Open ${said}` : undefined}
              focusable={spoken}
              onPress={() => onOpen(part)}
              style={[styles.cut, at]}
            >
              {shading}
            </Pressable>
          ) : (
            <View
              key={part.id}
              role={spoken ? "img" : undefined}
              aria-label={said}
              style={[styles.cut, at]}
            >
              {shading}
            </View>
          );
        })}
        {bare ? (
          <View
            style={[styles.cut, styles.bare, { left: bare.x, width: bare.width, height }]}
            role={spoken ? "img" : undefined}
            aria-label={spoken ? "Not going out" : undefined}
          />
        ) : null}
      </View>
      {over ? (
        <OverIncome
          at={over}
          height={height}
          faded={faded}
          said={spokenOverIncome ? spokenOver(level, currency) : undefined}
        />
      ) : null}
      {ringed !== undefined
        ? parts.map(({ part }, index) => {
            const cut = cuts[index];
            if (part.id !== ringed || !cut) return null;
            const around = strip.ringed.around;
            return (
              <View
                key="ringed"
                style={[
                  styles.ringed,
                  {
                    left: cut.x - around,
                    top: -around,
                    width: cut.width + 2 * around,
                    height: height + 2 * around,
                    borderColor: budgetKindColours[part.kind],
                  },
                ]}
              />
            );
          })
        : null}
    </View>
  );
});

function OverIncome({
  at,
  height,
  faded,
  said,
}: {
  at: { x: number; width: number };
  height: number;
  faded: boolean;
  said: string | undefined;
}) {
  const { around } = strip.over;
  const colour = faded ? seeThrough(strip.over.colour, strip.over.faded) : strip.over.colour;
  const box = { left: at.x, top: -around, width: at.width + around, height: height + 2 * around };
  return (
    <View
      role={said ? "img" : undefined}
      aria-label={said}
      aria-hidden={said === undefined}
      style={[styles.overIncome, box]}
    >
      <View style={[styles.overRing, { borderColor: colour }]} />
      <View style={[styles.overEdge, { backgroundColor: colour }]} />
    </View>
  );
}

function spokenOver(level: BreakdownLevel, currency: string): string {
  const over = level.amount - (level.comesIn ?? 0);
  return `${describeAmount(over, currency)} a month more goes out than comes in`;
}

function Cut({
  kind,
  seed,
  width,
  height,
  tone,
}: {
  kind: BreakdownPart["kind"];
  seed: string;
  width: number;
  height: number;
  tone: "strong" | "light" | "faded" | "out";
}) {
  const colour = budgetKindColours[kind];
  const pencil = seeThrough(colour, strip.shading[tone]);
  return (
    <>
      <Hatching
        width={width}
        height={height}
        apart={strip.apart}
        stroke={lineWidths.hairline}
        colour={pencil}
        faded={pencil}
        seed={seed}
      />
      <View
        style={[
          styles.outline,
          tone === "out" ? styles.dashed : null,
          { borderColor: seeThrough(colour, strip.outline[tone]) },
        ]}
      />
    </>
  );
}

function BackRow({
  level,
  parent,
  currency,
  wide,
  onBack,
}: {
  level: BreakdownLevel;
  parent: BreakdownLevel;
  currency: string;
  wide: boolean;
  onBack: () => void;
}) {
  const share = formatShare(level.amount, parent.shareOf);
  const backTo = parent.kind === null ? "all the money going out" : parent.name;
  return (
    <View style={styles.back}>
      <View style={styles.backMark}>
        <PictureButton small label={`Back to ${backTo}`} picture="previous" onPress={onBack} />
      </View>
      <Text style={styles.said} numberOfLines={1}>
        <Text role="heading" aria-level={3} style={styles.name}>
          {level.name}
        </Text>
        {wide ? (
          <>
            {" · "}
            <DraftedFigure
              figure={describeAmount(level.amount, currency)}
              was={wasOf(level.drafted, currency)}
            />
            {share ? ` · ${share}` : null}
          </>
        ) : null}
      </Text>
    </View>
  );
}

function TakenOutName({ name, look }: { name: string; look: TextStyle }) {
  const ink = useTickInk(budgetText.draft.ink);
  return <StruckTitle text={name} look={look} ink={ink} numberOfLines={1} />;
}

function Lines({
  level,
  currency,
  onOpen,
}: {
  level: BreakdownLevel;
  currency: string;
  onOpen: (part: BreakdownPart) => void;
}) {
  const cutOut = new Set(stripParts(level).flatMap(({ part, out }) => (out ? [part.id] : [])));
  return (
    <View style={styles.lines} role="list" aria-label={`${level.name}, broken down`}>
      {level.parts.map((part) => {
        const out = part.drafted.is === "removed";
        const added = part.drafted.is === "added";
        const share = out ? null : formatShare(part.amount, level.shareOf);
        const words: ReactNode = (
          <>
            <KindSwatch kind={part.kind} out={cutOut.has(part.id)} />
            <View style={styles.lineName}>
              {out ? (
                <TakenOutName name={part.name} look={takenOutLook} />
              ) : (
                <Text style={[styles.partName, added ? styles.drafted : null]} numberOfLines={1}>
                  {part.name}
                </Text>
              )}
            </View>
            <Text style={[styles.amount, out ? styles.outAmount : null]}>
              {out ? (
                describeAmount(part.amount, currency)
              ) : (
                <DraftedFigure
                  figure={describeAmount(part.amount, currency)}
                  was={wasOf(part.drafted, currency)}
                  added={added}
                />
              )}
            </Text>
            <Text style={styles.share}>{share ?? ""}</Text>
            <View style={styles.chevron}>
              {part.opens ? (
                <Picture picture="next" size={look.lines.chevron} colour={colours.faint} />
              ) : null}
            </View>
          </>
        );
        return (
          <View key={part.id} role="listitem" style={styles.lineRule}>
            {part.opens ? (
              <Pressable
                role="button"
                aria-label={`Open ${spokenPart(part, level, currency)}`}
                onPress={() => onOpen(part)}
                style={({ pressed }) => [styles.line, pressed ? styles.pressed : null]}
              >
                {words}
              </Pressable>
            ) : (
              <View style={styles.line} aria-label={spokenPart(part, level, currency)}>
                {words}
              </View>
            )}
            {part.under.length > 0 ? <ItemsUnder heading={part} currency={currency} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function ItemsUnder({ heading, currency }: { heading: BreakdownPart; currency: string }) {
  return (
    <View style={styles.under} role="list" aria-label={`${heading.name}'s items`}>
      {heading.under.map((item) => {
        const out = item.drafted.is === "removed";
        const added = item.drafted.is === "added";
        return (
          <View
            key={item.id}
            role="listitem"
            aria-label={spokenPart(item, null, currency)}
            style={styles.underLine}
          >
            <View style={styles.lineName}>
              {out ? (
                <TakenOutName name={item.name} look={takenOutItemLook} />
              ) : (
                <Text style={[styles.underItem, added ? styles.drafted : null]} numberOfLines={1}>
                  {item.name}
                </Text>
              )}
            </View>
            <Text style={[styles.underAmount, out ? styles.outAmount : null]}>
              {out ? (
                describeAmount(item.amount, currency)
              ) : (
                <DraftedFigure
                  figure={describeAmount(item.amount, currency)}
                  was={wasOf(item.drafted, currency)}
                  added={added}
                />
              )}
            </Text>
            <View style={styles.shareRoom} />
            <View style={styles.chevron} />
          </View>
        );
      })}
    </View>
  );
}

function spokenPart(part: BreakdownPart, level: BreakdownLevel | null, currency: string): string {
  const items = part.items === null ? [] : [itemsCount(part.items)];
  const amount = `${describeAmount(part.amount, currency)} a month`;
  if (part.drafted.is === "removed") {
    return [part.name, ...items, amount, "taken out in the draft"].join(", ");
  }
  const share = level ? formatShare(part.amount, level.shareOf) : null;
  const was = wasOf(part.drafted, currency);
  const drafted =
    part.drafted.is === "added" ? ["added in the draft"] : was ? [`${was} in the plan`] : [];
  return [part.name, ...items, amount, ...(share ? [share] : []), ...drafted].join(", ");
}

function wasOf(drafted: Drafted, currency: string): string | null {
  return drafted.is === "changed" ? describeAmount(drafted.was, currency) : null;
}

function itemsCount(items: number): string {
  return items === 1 ? "1 item" : `${items} items`;
}

const lines = look.lines;
const takenOutLook = { ...textStyle(lines.name), color: budgetText.draft.out };
const takenOutItemLook = { ...textStyle(lines.under.item), color: budgetText.draft.out };

const styles = StyleSheet.create({
  breakdown: { gap: look.apart },
  over: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  leaving: { position: "absolute" },
  strip: { position: "relative" },
  cuts: StyleSheet.absoluteFill,
  cut: { position: "absolute", top: 0, borderRadius: strip.corner, ...clipped },
  outline: {
    ...StyleSheet.absoluteFill,
    borderRadius: strip.corner,
    borderWidth: lineWidths.hairline,
  },
  dashed: { borderStyle: "dashed" },
  drafted: { color: budgetText.draft.ink },
  outAmount: { color: budgetText.draft.out },
  bare: {
    borderRadius: strip.corner,
    borderWidth: lineWidths.hairline,
    borderStyle: "dashed",
    borderColor: strip.bare,
  },
  ringed: {
    position: "absolute",
    borderWidth: strip.ringed.width,
    borderRadius: strip.ringed.corner,
  },
  overIncome: { position: "absolute", pointerEvents: "none" },
  overRing: {
    ...StyleSheet.absoluteFill,
    borderWidth: strip.over.ring,
    borderStyle: "dashed",
    borderRadius: strip.over.corner,
  },
  overEdge: {
    position: "absolute",
    left: -strip.over.edge / 2,
    top: 0,
    bottom: 0,
    width: strip.over.edge,
    borderRadius: strip.over.edge / 2,
  },
  drawnOut: { height: strip.drawnOut.height },
  drawnOutLines: { position: "absolute", left: 0, top: -look.apart / 2 },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: look.back.gap,
    minHeight: look.back.row,
  },
  backMark: { marginLeft: -look.back.before },
  name: textStyle(look.back.name),
  said: { ...textStyle(look.back.said), flexShrink: 1, fontVariant: ["tabular-nums"] },
  lines: { marginTop: lines.above - look.apart },
  lineRule: { borderBottomWidth: lineWidths.hairline, borderBottomColor: colours.rule },
  line: { flexDirection: "row", alignItems: "center", gap: lines.gap, minHeight: lines.row },
  pressed: { backgroundColor: colours.picked },
  lineName: { flex: 1, minWidth: 0 },
  partName: textStyle(lines.name),
  amount: { ...textStyle(lines.amount), fontVariant: ["tabular-nums"] },
  under: { paddingBottom: lines.under.after },
  underLine: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: lines.gap,
    paddingVertical: lines.under.apart,
    paddingLeft: budgetText.kind.swatch + lines.gap,
  },
  underItem: textStyle(lines.under.item),
  underAmount: { ...textStyle(lines.under.item), fontVariant: ["tabular-nums"] },
  share: {
    ...textStyle(lines.share),
    width: lines.shareWidth,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  shareRoom: { width: lines.shareWidth },
  chevron: { width: lines.chevron },
});
