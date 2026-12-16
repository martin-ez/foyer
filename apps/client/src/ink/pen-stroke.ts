import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { encodeSamples } from "@foyer/shared";
import { Input, type Stroke, StrokeSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import type { PencilTool } from "../../modules/foyer-ink";
import type { PenPoint } from "../page/pen-sheet";
import type { DrawnStroke } from "./ink-writing";

/** The brush a pen draws a stroke with: the pen or the even line, its ink, and its size. */
export type PenBrush = { tool: Exclude<PencilTool, "eraser">; colour: number; size: number };

/** A stroke a pen other than the Apple Pencil is drawing on a page, from the point it touched
 *  down, at `drawnAt` in milliseconds since 1970: its samples, each no earlier than the one before,
 *  with the pen's pressure, and its tilt when the pen told it as it touched down. */
export class PenStroke {
  readonly #drawnAt: number;
  readonly #from: number;
  readonly #brush: PenBrush;
  readonly #tilts: boolean;
  readonly #samples = {
    x: [] as number[],
    y: [] as number[],
    time: [] as number[],
    force: [] as number[],
    altitude: [] as number[],
    azimuth: [] as number[],
  };

  constructor(first: PenPoint, drawnAt: number, brush: PenBrush) {
    this.#drawnAt = drawnAt;
    this.#from = first.time;
    this.#brush = brush;
    this.#tilts = first.altitude !== undefined && first.azimuth !== undefined;
    this.add([first]);
  }

  /** Adds the points the pen passed through, in the order it did. */
  add(points: readonly PenPoint[]): void {
    const samples = this.#samples;
    for (const point of points) {
      const last = samples.time.at(-1) ?? 0;
      samples.x.push(point.x);
      samples.y.push(point.y);
      samples.time.push(Math.max(last, point.time - this.#from));
      samples.force.push(Math.min(1, Math.max(0, point.pressure)));
      if (this.#tilts) {
        samples.altitude.push(point.altitude ?? samples.altitude.at(-1) ?? 0);
        samples.azimuth.push(point.azimuth ?? samples.azimuth.at(-1) ?? 0);
      }
    }
  }

  /** The stroke so far, as the household takes it. */
  get drawn(): DrawnStroke {
    const { tool, colour, size } = this.#brush;
    return {
      drawnAt: this.#drawnAt,
      input: Input.STYLUS,
      tool: tool === "monoline" ? Tool.MONOLINE : Tool.PEN,
      colour,
      size,
      ...this.#samples,
    };
  }
}

/** A stroke being drawn, as a page draws its strokes, under `id`. */
export function strokeOf(id: string, pageId: string, drawn: DrawnStroke): Stroke {
  const { drawnAt, input, tool, colour, size, x, y, time, force, altitude, azimuth } = drawn;
  const told = (values: readonly number[]) => (values.length > 0 ? values : undefined);
  return create(StrokeSchema, {
    id,
    pageId,
    drawnAt: timestampFromMs(Math.round(drawnAt)),
    input,
    tool,
    colour,
    size,
    samples: encodeSamples({
      x,
      y,
      time,
      force: told(force),
      altitude: told(altitude),
      azimuth: told(azimuth),
    }),
  });
}
