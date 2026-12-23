import { decodeSamples } from "@foyer/shared";
import type { TodaysStroke } from "./today";

const penGrowth = 0.37;

/** Ink as an SVG picture, on white paper of the size it was drawn on, with each pen stroke as wide
 *  as it was pressed. */
export function inkPicture(
  { width, height }: { width: number; height: number },
  strokes: readonly Pick<TodaysStroke, "id" | "tool" | "colour" | "size" | "samples">[],
): string {
  const [across, down] = [round(width), round(height)];
  const drawn = [...strokes].sort((a, b) => (a.id < b.id ? -1 : 1)).map(strokePath);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${across} ${down}" width="${across}" height="${down}">`,
    `<rect width="${across}" height="${down}" fill="#fff"/>`,
    ...drawn,
    "</svg>",
  ].join("");
}

function strokePath(stroke: Pick<TodaysStroke, "tool" | "colour" | "size" | "samples">): string {
  const { x, y, force } = decodeSamples(new Uint8Array(stroke.samples));
  const size = Math.fround(stroke.size);
  const widthAt = (at: number) =>
    stroke.tool === "pen" ? round(size + (size + 4) * penGrowth * (force?.[at] ?? 0)) : round(size);
  const parts: { width: number; points: string[] }[] = [];
  x.forEach((across, at) => {
    const point = `${round(across)} ${round(y[at] ?? 0)}`;
    const width = widthAt(at);
    const last = parts.at(-1);
    if (last?.width === width) last.points.push(point);
    else parts.push({ width, points: [last?.points.at(-1) ?? point, point] });
  });
  const colour = `#${stroke.colour.toString(16).padStart(6, "0")}`;
  const lines = parts.map(
    ({ width, points }) => `<path stroke-width="${width}" d="M${points.join("L")}"/>`,
  );
  return `<g fill="none" stroke="${colour}" stroke-linecap="round" stroke-linejoin="round">${lines.join("")}</g>`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
