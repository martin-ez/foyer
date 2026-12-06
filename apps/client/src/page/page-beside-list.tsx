import { a4Portrait, type PageSize } from "@foyer/shared";
import { type ReactNode, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import { useLayout } from "../design/styles";
import { type Box, besideList, nextPageEdge } from "./beside-list";
import { PageBar, type PageKind, type Turning, TurningEdge } from "./page-bar";
import { type FittedPage, PageFitContext, type PageFitting } from "./page-fit";
import { deskMargin, type Size } from "./sheet-camera";

/** A view's page beside its list on a wide screen, as a notebook's or a day's (`kind`): `title`
 *  and `list` on the left, and the page, `children`, on the right under its bar, which says
 *  `where` it is, with `turning`'s arrows and the button that gives it the whole width. With the
 *  whole width (`spread`), the list goes, the title spans the view, the page is fitted by its
 *  width, and, with `onTurn`, the next page's edge peeks in at the right. On a phone, or unless
 *  it's `beside` its list, the title, the list and the page lie one under the other.
 *  `page` is the page's size, which sizes its column; without it, there's no bar. */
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
  children,
}: {
  kind: PageKind;
  beside?: boolean;
  title: ReactNode;
  list: ReactNode;
  page?: PageSize;
  where?: string;
  turning?: Turning;
  spread: boolean;
  onSpread: (spread: boolean) => void;
  onTurn?: () => void;
  children: ReactNode;
}) {
  const layout = useLayout();
  const [view, setView] = useState<Size | null>(null);
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const [edgeHeight, setEdgeHeight] = useState(0);
  const lies = !layout.wide || !beside ? "stacked" : spread && page ? "spread" : "beside";
  const at = lies === "beside" && view ? besideList(view, page ?? a4Portrait, layout) : null;
  const fitting = useMemo<PageFitting>(
    () => ({ fit: lies === "spread" ? "width" : "page", onFitted: setFitted }),
    [lies],
  );
  const measure = ({ nativeEvent }: LayoutChangeEvent) =>
    setView({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
  const edge = nextPageEdge(layout);

  return (
    <View style={styles.fill} onLayout={measure}>
      <View style={lies === "beside" ? placed(at?.list) : null}>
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
        {lies === "spread" && onTurn ? (
          <View
            style={{ width: edge }}
            onLayout={({ nativeEvent }) => setEdgeHeight(nativeEvent.layout.height)}
          >
            <TurningEdge
              kind={kind}
              top={fitted ? Math.max(0, edgeHeight - fitted.deskHeight + fitted.top) : 0}
              onTurn={onTurn}
            />
          </View>
        ) : lies === "spread" ? (
          <View style={{ width: edge }} />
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
  natural: { flexShrink: 0 },
  away: { display: "none" },
  spread: { flex: 1, flexDirection: "row" },
});
