import { a4Portrait, type PageSize } from "@foyer/shared";
import { type ReactNode, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  type LayoutChangeEvent,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useLayout } from "../design/styles";
import { useSheetsOverList } from "../shell/sheets";
import { type Box, backCoverEdge, besideList, nextPageEdge } from "./beside-list";
import {
  BackCover,
  type NextPage,
  PageBar,
  type PageKind,
  type Turning,
  TurningEdge,
} from "./page-bar";
import { type FittedPage, PageFitContext, type PageFitting } from "./page-fit";
import { deskMargin, type Size } from "./sheet-camera";

/** A view's page, `children`, beside its list on a wide screen, under its bar, with sheets over
 *  the list. With the whole width, the list goes and the page is fitted by its width. On a phone,
 *  or unless it's `beside` its list, the title, the list and the page lie in a column. */
export function PageBesideList({
  kind,
  beside = true,
  title,
  list,
  page,
  where,
  turning,
  spread,
  onSpread,
  onTurn,
  next,
  cover,
  children,
}: {
  /** What the page is: a notebook's or a day's. */
  kind: PageKind;
  beside?: boolean;
  /** The view's title row, above the list, or across the view with the page's whole width. */
  title: ReactNode;
  list: ReactNode;
  /** The page's size, which sizes its column; without it, there's no bar. */
  page?: PageSize;
  /** Where the page is, such as Page 11 of 12, said in its bar. */
  where?: string;
  turning?: Turning;
  /** Whether the page has the whole width. */
  spread: boolean;
  onSpread: (spread: boolean) => void;
  /** Turns to the next page, from its edge peeking in at the right while it has the whole width. */
  onTurn?: () => void;
  /** What's printed on the next page, which its edge shows. */
  next?: NextPage;
  /** The colour of the notebook's back cover, which lies in the next page's place after its last
   *  page. */
  cover?: string;
  children: ReactNode;
}) {
  const layout = useLayout();
  const [view, setView] = useState<Size | null>(null);
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const [edgeHeight, setEdgeHeight] = useState(0);
  const lies = !layout.wide || !beside ? "stacked" : spread && page ? "spread" : "beside";
  const listRef = useRef<HostInstance>(null);
  useSheetsOverList(listRef, lies === "beside");
  const at = lies === "beside" && view ? besideList(view, page ?? a4Portrait, layout) : null;
  const fitting = useMemo<PageFitting>(
    () => ({ fit: lies === "spread" ? "width" : "page", onFitted: setFitted }),
    [lies],
  );
  const measure = ({ nativeEvent }: LayoutChangeEvent) =>
    setView({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
  const edge = nextPageEdge(layout);
  const edgeTop = fitted ? Math.max(0, edgeHeight - fitted.deskHeight + fitted.top) : 0;
  const scale = fitted && page && page.width > 0 ? fitted.width / page.width : 0;

  return (
    <View style={styles.fill} onLayout={measure}>
      <View ref={listRef} style={[styles.above, lies === "beside" ? placed(at?.list) : null]}>
        {title}
        <View
          style={lies === "spread" ? styles.away : lies === "beside" ? styles.fill : styles.natural}
        >
          {list}
        </View>
      </View>
      <View
        style={
          lies === "beside" ? placed(at?.page) : lies === "spread" ? styles.spread : styles.fill
        }
      >
        {lies === "beside" && page ? (
          <PageBar
            kind={kind}
            where={where}
            turning={turning}
            width={fitted?.width ?? at?.pageWidth}
            onWholeWidth={() => onSpread(true)}
          />
        ) : null}
        <View
          style={
            lies === "spread"
              ? [styles.fill, { marginLeft: layout.margin - deskMargin, marginRight: -deskMargin }]
              : styles.fill
          }
        >
          <PageFitContext value={fitting}>{children}</PageFitContext>
        </View>
        {lies === "spread" ? (
          <View
            style={{ width: edge }}
            onLayout={({ nativeEvent }) => setEdgeHeight(nativeEvent.layout.height)}
          >
            {onTurn ? (
              <TurningEdge kind={kind} top={edgeTop} next={next} scale={scale} onTurn={onTurn} />
            ) : cover ? (
              <BackCover colour={cover} top={edgeTop} width={backCoverEdge(layout)} />
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function placed(box: Box | undefined): ViewStyle {
  if (!box) return styles.away;
  return { position: "absolute", ...box };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { zIndex: 1 },
  natural: { flexShrink: 0 },
  away: { display: "none" },
  spread: { flex: 1, flexDirection: "row" },
});
