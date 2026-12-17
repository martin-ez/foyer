import type { PageSize } from "@foyer/shared";
import { type ReactNode, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import { clipped } from "../design/styles";
import { sizes } from "../design/tokens";
import { CaptureAside } from "../shell/capture-place";
import { useCovered, useInFront } from "../shell/in-front";
import { useSpreadOverPapers } from "../shell/papers-over-list";
import { PageStrip } from "./page-bar";
import { type FittedPage, PageFitContext, type PageFitting, type PageSpreading } from "./page-fit";
import { PageMap, PageMapContext } from "./page-map";
import { deskMargin, type Fit, openingScale, type Size } from "./sheet-camera";
import { WritingContext } from "./writing";
import { useZoomKeys } from "./zoom-keys";
import { useZoomSteps } from "./zoom-motion";
import { type StepWidths, spreadOf, stepSlop, widthAt, type ZoomedPaper } from "./zoom-steps";

/** A paper's page alone under its view's title, `children`, such as a phone's day or any week. It
 *  lies under `above`, with `below` and, `besideWidth` wide at its right, `beside`, on a desk
 *  `inset` in. Two fingers spread it over all of them to the screen's edges, then closer. */
export function PageUnderTitle({
  kind,
  name,
  where,
  place = "over the list",
  size,
  fit,
  aside,
  down,
  from,
  inset = noInset,
  above,
  below,
  beside,
  besideWidth = 0,
  corner,
  children,
}: {
  kind: ZoomedPaper;
  /** What the view is called, which the strip says edge to edge. */
  name: string;
  /** Where the page is, such as Page 11 of 12, which the strip says edge to edge. */
  where?: string;
  /** Where the page lies in its place, which the strip's ‹ lays it back: over the list unless
   *  there's none, as beside a wide screen's week. */
  place?: string;
  /** The page's size, without which it doesn't spread. */
  size?: PageSize;
  /** How the page is fitted to its desk: by its width, or by its height, at least as wide. */
  fit: Fit;
  /** The room the page needs beside its left edge, for what's printed there, such as a day's
   *  hours. */
  aside?: number;
  /** How many of the page's points from its top a fit by its height fits down the room, such as a
   *  week's columns, and the point across it that opens at the room's left. */
  down?: number;
  from?: number;
  inset?: { left: number; right: number };
  above: ReactNode;
  below?: ReactNode;
  beside?: (fitted: FittedPage | null) => ReactNode;
  besideWidth?: number;
  /** What lies in the capture's corner while the page lies in its place, such as New note. */
  corner?: ReactNode;
  children: ReactNode;
}) {
  const [view, setView] = useState<Size | null>(null);
  const [aboveHeight, setAboveHeight] = useState(0);
  const [pages, setPages] = useState<Size | null>(null);
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const measure = (set: (size: Size) => void) => (event: LayoutChangeEvent) =>
    set({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height });

  const fittedWidth = fitted?.width;
  const edgeWidth =
    size && view && size.width > 0
      ? size.width * openingScale({ ...view, aside, down, margin: 0 }, size, fit)
      : undefined;
  const steps = useMemo<StepWidths | null>(
    () =>
      fittedWidth !== undefined && edgeWidth !== undefined
        ? { fitted: fittedWidth, edge: edgeWidth }
        : null,
    [fittedWidth, edgeWidth],
  );
  const zoom = useZoomSteps(kind, steps);
  const [map] = useState(() => new PageMap());
  const inFront = useInFront();
  const layersInFront = useCovered();
  useZoomKeys(zoom, steps !== null && inFront && !layersInFront);
  const width = zoom.width ?? fittedWidth ?? 0;
  const out = steps ? spreadOf(steps, width).toEdge : 0;
  const spreads = out > 0 && view !== null && pages !== null;
  useSpreadOverPapers(spreads ? out : 0);

  const box: ViewStyle | null = spreads
    ? boxAt(
        {
          left: inset.left,
          top: 0,
          width: pages.width - besideWidth - inset.left - inset.right,
          height: pages.height,
        },
        { left: 0, top: -aboveHeight, width: view.width, height: view.height },
        out,
      )
    : null;
  const margin = deskMargin * (1 - out);
  const boxWidth = typeof box?.width === "number" ? box.width : 0;
  const leftMargin = Math.max(margin, aside ?? 0);
  const room = boxWidth - leftMargin - margin;
  const left =
    spreads && steps && width <= widthAt(steps, "edge") + stepSlop && width <= room + stepSlop
      ? leftMargin + Math.max(0, room - width) / 2
      : undefined;
  const { byLayout, largest, onWidth, onLetGo, onCatch, onDoubleTap } = zoom;
  const spreading = useMemo<PageSpreading | undefined>(
    () =>
      steps && largest !== null
        ? {
            smallest: steps.fitted,
            largest,
            edge: widthAt(steps, "edge"),
            covered: spreads ? sizes.strip * out : 0,
            left,
            width,
            byLayout,
            onWidth,
            onLetGo,
            onCatch,
            onDoubleTap,
          }
        : undefined,
    [steps, largest, left, width, spreads, out, byLayout, onWidth, onLetGo, onCatch, onDoubleTap],
  );
  const fitting = useMemo<PageFitting>(
    () => ({
      fit,
      aside,
      down,
      from,
      margin: spreads ? margin : undefined,
      onFitted: spreads ? undefined : setFitted,
      spread: spreading,
    }),
    [fit, aside, down, from, spreads, margin, spreading],
  );

  return (
    <WritingContext value={zoom.pencil}>
      <View style={styles.fill} onLayout={measure(setView)}>
        <View
          style={styles.above}
          onLayout={({ nativeEvent }) => setAboveHeight(nativeEvent.layout.height)}
        >
          {above}
        </View>
        <View style={[styles.pages, spreads ? styles.overAll : null]} onLayout={measure(setPages)}>
          <View
            style={
              box
                ? [box, styles.overAll]
                : [styles.fill, size ? { marginLeft: inset.left, marginRight: inset.right } : null]
            }
          >
            <PageFitContext value={fitting}>
              <PageMapContext value={map}>{children}</PageMapContext>
            </PageFitContext>
          </View>
          {beside ? (
            <View style={[styles.beside, { width: besideWidth }]}>{beside(fitted)}</View>
          ) : null}
        </View>
        {below}
        <CaptureAside aside={spreads} />
        {spreads ? (
          <PageStrip
            name={name}
            where={where}
            back={`Lay ${paperWords[kind]} back ${zoom.back === "edge" ? "edge to edge" : place}`}
            shown={out}
            writing={zoom.writing}
            onBack={zoom.stepBack}
            map={map}
            onEdge={() => zoom.moveTo("edge")}
          />
        ) : (
          corner
        )}
      </View>
    </WritingContext>
  );
}

const noInset = { left: 0, right: 0 };

const paperWords: Record<ZoomedPaper, string> = {
  notebook: "the notebook",
  day: "the day's page",
  week: "the week",
};

type Frame = { left: number; top: number; width: number; height: number };

function boxAt(from: Frame, to: Frame, share: number): ViewStyle {
  const along = (a: number, b: number) => a + (b - a) * share;
  return {
    position: "absolute",
    left: along(from.left, to.left),
    top: along(from.top, to.top),
    width: along(from.width, to.width),
    height: along(from.height, to.height),
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { zIndex: 1 },
  pages: { flex: 1, flexDirection: "row" },
  overAll: { zIndex: 2 },
  beside: clipped,
});
