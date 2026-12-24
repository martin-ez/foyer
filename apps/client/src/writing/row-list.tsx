import { type ReactNode, useRef } from "react";
import { type HostInstance, View } from "react-native";
import type { PageParts } from "../frame/parts";
import { LandingMark } from "../moving/landing-mark";
import { useHolds } from "../moving/use-holds";
import { useEditor } from "./editor-context";
import { Gliding } from "./gliding";
import type { Paper } from "./paper";
import { useFieldsAtRest } from "./typing-field";

/** The rows of a page, which people write in and move where they are: one they rest a finger on
 *  lifts, a mark shows where it would land, and the others glide to their new places. */
export function RowList({
  paper,
  parts,
  rowIds,
  children,
}: {
  paper: Paper;
  parts: PageParts;
  rowIds: readonly string[];
  children: ReactNode;
}) {
  const editor = useEditor();
  const list = useRef<HostInstance>(null);
  useHolds(paper, parts);
  useFieldsAtRest(list);
  return (
    <View ref={list} style={styles.rows}>
      <LandingMark paper={paper} parts={parts} />
      <Gliding rowIds={rowIds} parts={parts} rowBeingTyped={() => editor.on.get()?.id ?? null}>
        {children}
      </Gliding>
    </View>
  );
}

const styles = {
  rows: { userSelect: "none", WebkitTouchCallout: "none" } as object,
};
