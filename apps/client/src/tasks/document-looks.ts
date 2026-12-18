import { colours, documents, textStyle } from "../design/tokens";
import type { LineLook, LineLooks } from "../text/line-editor";
import type { LineKind } from "../text/lines";

const lines = documents.lines;

function lookOf({
  look,
  lineHeight,
  above,
}: {
  look: Parameters<typeof textStyle>[0];
  lineHeight: number;
  above: number;
}): LineLook {
  const style = textStyle(look);
  return {
    size: look.size,
    lineHeight,
    bold: look.weight !== "regular",
    weight: style.fontWeight,
    above,
    drop: 0,
    colour: colours[look.colour],
    family: style.fontFamily,
    letterSpacing: style.letterSpacing,
    capitals: look.capitals,
  };
}

const kindLooks: Record<LineKind, LineLook> = {
  paragraph: lookOf(lines.paragraph),
  heading1: lookOf(lines.heading1),
  heading2: lookOf(lines.heading2),
  heading3: lookOf(lines.heading3),
  task: lookOf(lines.task),
  budget: lookOf(lines.task),
  bulleted: lookOf(lines.listed),
  numbered: lookOf(lines.listed),
  note: lookOf(lines.task),
  event: lookOf(lines.task),
};

/** How the lines of an item's document look, each kind as `documents.lines` sets it. */
export const documentLooks: LineLooks = {
  of: (kind) => kindLooks[kind],
  colour: colours[lines.paragraph.look.colour],
  family: textStyle(lines.paragraph.look).fontFamily ?? "",
  step: lines.step,
  marker: lines.column,
  ring: lines.ring,
  markerColour: colours[lines.marker.colour],
  centredMarkers: true,
};
