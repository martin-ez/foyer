import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  type Box,
  encodeSamples,
  imageStickerSize,
  itemPageId,
  itemStickerSize,
  noteStickerSize,
  type PageSize,
} from "@foyer/shared";
import { Input, StrokeSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import {
  type Sticker,
  StickerKind,
  StickerSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { Group, RoundedRect } from "react-native-skia";
import { describe, expect, it } from "vitest";
import { colours, lines, radii } from "../src/design/tokens";
import { PageDrawing } from "../src/page/page-drawing";
import { holdsInk, StackedDrawing, sameDrawn } from "../src/page/stacked-drawing";
import { cutTo, grown, inStackingOrder, stackOnPage } from "../src/page/stacking";
import { stickerBounds } from "../src/page/sticker-layout";
import { inkAndText, thingsOnPage } from "../src/page/things-on-page";
import { layOutGroup } from "../src/text/text-layout";
import { expectToMatchGoldenImage } from "./golden-image";
import { textFonts } from "./text-fonts";

const { Skia, fonts } = textFonts();

const pageId = itemPageId("019a8f4e-5c00-7000-8000-0000000000c1");

const page = { width: 320, height: 140 };

function thing(key: string, at: number, box: Box) {
  return { key, id: key, at, sticker: key.startsWith("sticker"), bounds: () => box };
}

function sticker(id: string, placedAt: number, at = { x: 40, y: 40 }): Sticker {
  return create(StickerSchema, {
    id,
    pageId,
    x: at.x,
    y: at.y,
    kind: StickerKind.TASK,
    itemId: `item ${id}`,
    placedAt: timestampFromMs(placedAt),
  });
}

function stroke(id: string, drawnAt: number, from: { x: number; y: number }, to = from) {
  const count = 20;
  const steps = Array.from({ length: count }, (_, index) => index / (count - 1));
  return create(StrokeSchema, {
    id,
    pageId,
    drawnAt: timestampFromMs(drawnAt),
    input: Input.PENCIL,
    tool: Tool.MONOLINE,
    colour: 0x1f5fd6,
    size: 8,
    samples: encodeSamples({
      x: steps.map((step) => from.x + (to.x - from.x) * step),
      y: steps.map((step) => from.y + (to.y - from.y) * step),
      time: steps.map((step) => step * 100),
    }),
  });
}

function textGroup(id: string, placedAt: number, at: { x: number; y: number }, markdown: string) {
  const group = { id, pageId, ...at, width: 150, placedAt: timestampFromMs(placedAt) };
  const laidOut = layOutGroup(Skia, fonts, group as TextGroup, [
    { id: `${id} block`, markdown } as TextBlock,
  ]);
  return { ...laidOut, box: { x: 0, y: 0, ...page } };
}

function stackOf(parts: {
  stickers?: Sticker[];
  strokes?: ReturnType<typeof stroke>[];
  text?: ReturnType<typeof textGroup>[];
}) {
  return stackOnPage(
    thingsOnPage({
      pageId,
      stickers: parts.stickers ?? [],
      placeOf: (sticker) => sticker,
      reachOf: () => null,
      strokes: parts.strokes ?? [],
      strokesFrom: [],
      text: parts.text ?? [],
    }),
  );
}

function StackedPage({
  stacking,
  stickers,
}: {
  stacking: ReturnType<typeof stackOf>;
  stickers: Sticker[];
}) {
  const levels = Array.from({ length: stacking.top }, (_, level) => level);
  return (
    <PageDrawing size={page}>
      {levels.map((level) => {
        const run = stacking.runs.find((each) => each.level === level);
        if (run) {
          const drawn = run.things.flatMap(({ drawn }) => (drawn ? [drawn] : []));
          return <StackedDrawing key={level} skia={Skia} drawn={drawn} page={page} />;
        }
        const card = stickers.find(({ id }) => stacking.levelOf.get(`sticker ${id}`) === level);
        if (!card) return null;
        return (
          <Group key={level}>
            <RoundedRect {...cardShape(card)} color={colours.sticker} />
            <RoundedRect
              {...cardShape(card)}
              color={colours.faint}
              style="stroke"
              strokeWidth={lines.hairline}
            />
          </Group>
        );
      })}
    </PageDrawing>
  );
}

function cardShape(card: Sticker) {
  const { width, height } = itemStickerSize;
  return { x: card.x, y: card.y, width, height, r: radii.sticker };
}

describe("stackOnPage", () => {
  const card = { x: 40, y: 40, width: 100, height: 30 };
  const over = { x: 60, y: 50, width: 120, height: 10 };
  const apart = { x: 10, y: 100, width: 40, height: 20 };

  it("stacks ink drawn after a sticker over it, and ink drawn before it under it", () => {
    const stacking = stackOnPage([
      thing("stroke before", 1, over),
      thing("sticker", 2, card),
      thing("stroke after", 3, over),
    ]);

    expect(Object.fromEntries(stacking.levelOf)).toEqual({
      "stroke before": 0,
      sticker: 1,
      "stroke after": 2,
    });
    expect(stacking.runs.map(({ level, things }) => [level, things.map(({ key }) => key)])).toEqual(
      [
        [0, ["stroke before"]],
        [2, ["stroke after"]],
      ],
    );
  });

  it("keeps ink and text that lie over no sticker at the bottom, in one run in the order they were placed", () => {
    const stacking = stackOnPage([
      thing("text", 4, apart),
      thing("sticker", 1, card),
      thing("stroke", 3, apart),
    ]);

    expect(stacking.runs.map(({ level, things }) => [level, things.map(({ key }) => key)])).toEqual(
      [[0, ["stroke", "text"]]],
    );
  });

  it("keeps what's placed later over what it covers, where that lies over a sticker", () => {
    const stacking = stackOnPage([
      thing("sticker", 1, card),
      thing("stroke over the sticker", 2, over),
      thing("stroke over that one", 3, { x: 170, y: 52, width: 40, height: 40 }),
      thing("stroke apart", 4, apart),
    ]);

    expect(stacking.levelOf.get("stroke over that one")).toBe(2);
    expect(stacking.levelOf.get("stroke apart")).toBe(0);
  });

  it("stacks each sticker over those placed before it, with the ink between them", () => {
    const stacking = stackOnPage([
      thing("sticker first", 1, card),
      thing("stroke", 2, over),
      thing("sticker second", 3, { ...card, x: 50 }),
    ]);

    expect(Object.fromEntries(stacking.levelOf)).toEqual({
      "sticker first": 1,
      stroke: 2,
      "sticker second": 3,
    });
    expect(stacking.top).toBe(5);
  });

  it("settles things placed at the same moment by id", () => {
    const stacking = stackOnPage([
      { ...thing("sticker", 1, card), id: "b" },
      { ...thing("stroke", 1, over), id: "a" },
    ]);

    expect(stacking.levelOf.get("stroke")).toBe(0);
  });

  it("lifts what's held above everything, or above the bottom on a page with no stickers", () => {
    expect(stackOnPage([thing("stroke", 1, over)]).top).toBe(1);
    expect(stackOnPage([thing("sticker", 1, card), thing("stroke", 2, over)]).top).toBe(3);
  });

  it("stacks text with ink, by when each was placed", () => {
    const text = textGroup("note", 3, { x: 60, y: 44 }, "Bring the cake");
    const stacking = stackOf({
      stickers: [sticker("cake", 2)],
      strokes: [stroke("before", 1, { x: 50, y: 50 }, { x: 120, y: 50 })],
      text: [text],
    });

    expect(stacking.levelOf.get("stroke before")).toBe(0);
    expect(stacking.levelOf.get("text note")).toBe(2);
  });
});

describe("inStackingOrder", () => {
  it("orders things by when they were placed, then by id", () => {
    const ordered = inStackingOrder([
      { at: 3, id: "a" },
      { at: 1, id: "c" },
      { at: 1, id: "b" },
    ]);

    expect(ordered.map(({ id }) => id)).toEqual(["b", "c", "a"]);
  });
});

describe("grown and cutTo", () => {
  const box = { x: 10, y: 20, width: 30, height: 40 };

  it("grows a box on every side", () => {
    expect(grown(box, 2)).toEqual({ x: 8, y: 18, width: 34, height: 44 });
  });

  it("cuts a box to the part inside another, or to nothing where they don't meet", () => {
    expect(cutTo(box, { x: 0, y: 30, width: 25, height: 100 })).toEqual({
      x: 10,
      y: 30,
      width: 15,
      height: 30,
    });
    expect(cutTo(box, { x: 100, y: 100, width: 10, height: 10 })).toMatchObject({
      width: 0,
      height: 0,
    });
  });
});

describe("thingsOnPage", () => {
  it("puts another page's ink shown in a box at the box, cut off at its edges", () => {
    const column = { x: 100, y: 10, width: 50, height: 60 };
    const day = stroke("day", 1, { x: 10, y: 20 }, { x: 200, y: 20 });
    const [shown] = thingsOnPage({
      pageId,
      stickers: [],
      placeOf: (sticker) => sticker,
      reachOf: () => null,
      strokes: [],
      strokesFrom: [{ pageId: "day:2026-12-10", box: column, strokes: [day] }],
      text: [],
    });

    const bounds = shown?.bounds();
    expect(bounds?.x).toBeCloseTo(106);
    expect(bounds?.y).toBeCloseTo(26);
    expect(bounds?.width).toBeCloseTo(44);
    expect(bounds?.height).toBeCloseTo(8);
    expect(shown?.drawn).toEqual({ stroke: day, box: column });
  });

  it("holds each sticker as big as it's told, and by default as big as it is", () => {
    const picture = create(StickerSchema, {
      ...sticker("picture", 1),
      kind: StickerKind.IMAGE,
      imageWidth: 1000,
      imageHeight: 3000,
    });
    const things = (sizeOf?: (sticker: Sticker) => PageSize) =>
      thingsOnPage({
        pageId,
        stickers: [picture],
        placeOf: (sticker) => sticker,
        reachOf: () => null,
        ...(sizeOf ? { sizeOf } : {}),
        strokes: [],
        strokesFrom: [],
        text: [],
      });
    const own = imageStickerSize({ width: 1000, height: 3000 }, false);
    const told = { width: 144, height: 400 };

    const bottomOf = (box?: Box) => (box ? box.y + box.height : 0);
    const ownBottom = bottomOf(things()[0]?.bounds());

    expect(ownBottom).toBeGreaterThan(40 + own.height);
    expect(ownBottom).toBeLessThan(40 + told.height);
    expect(bottomOf(things(() => told)[0]?.bounds())).toBeGreaterThan(40 + told.height);
  });

  it("draws the page's own text in its points, and another page's within its box", () => {
    const own = textGroup("own", 1, { x: 10, y: 10 }, "Here");
    const column = { x: 160, y: 0, width: 100, height: 100 };
    const other = { ...textGroup("other", 2, { x: 10, y: 10 }, "There"), box: column };
    other.group = { ...other.group, pageId: "day:2026-12-10" };
    const things = thingsOnPage({
      pageId,
      stickers: [],
      placeOf: (sticker) => sticker,
      reachOf: () => null,
      strokes: [],
      strokesFrom: [],
      text: [own, other],
    });

    expect(things.map(({ drawn }) => drawn)).toEqual([{ text: own }, { text: other, box: column }]);
    expect(things[1]?.bounds().x).toBeGreaterThanOrEqual(column.x);
  });
});

describe("inkAndText", () => {
  it("draws a page's ink and text in the order they were placed", () => {
    const first = stroke("first", 1, { x: 10, y: 10 });
    const text = textGroup("note", 2, { x: 10, y: 10 }, "Over the first");
    const last = stroke("last", 3, { x: 10, y: 10 });

    expect(inkAndText([last, first], [text])).toEqual([
      { stroke: first },
      { text },
      { stroke: last },
    ]);
  });
});

describe("holdsInk and sameDrawn", () => {
  const line = stroke("line", 1, { x: 10, y: 10 });
  const text = textGroup("note", 2, { x: 10, y: 10 }, "Words");
  const box = { x: 0, y: 0, width: 10, height: 10 };

  it("tells ink from text alone", () => {
    expect(holdsInk([{ text }, { stroke: line }])).toBe(true);
    expect(holdsInk([{ text }])).toBe(false);
  });

  it("finds the same strokes and text in the same boxes the same, and anything else different", () => {
    expect(sameDrawn([{ stroke: line }, { text }], [{ stroke: line }, { text }])).toBe(true);
    expect(sameDrawn([{ stroke: line }], [{ stroke: line, box }])).toBe(false);
    expect(sameDrawn([{ text }], [{ text, by: { x: 1, y: 0 } }])).toBe(false);
    expect(sameDrawn([{ stroke: line }, { text }], [{ text }, { stroke: line }])).toBe(false);
    expect(sameDrawn([{ stroke: line }], [])).toBe(false);
  });
});

describe("stickerBounds", () => {
  it("holds a sticker's paper and the shadow it casts", () => {
    const bounds = stickerBounds(StickerKind.TASK, { x: 40, y: 40 }, itemStickerSize, null);

    expect(bounds.x).toBeLessThan(40);
    expect(bounds.y).toBeLessThan(40);
    expect(bounds.x + bounds.width).toBeGreaterThan(40 + itemStickerSize.width);
    expect(bounds.y + bounds.height).toBeGreaterThan(40 + itemStickerSize.height);
  });

  it("reaches as far down as an event runs, and holds a note's slip as it's turned", () => {
    const event = stickerBounds(StickerKind.EVENT, { x: 0, y: 0 }, itemStickerSize, 200);
    const task = stickerBounds(StickerKind.TASK, { x: 0, y: 0 }, noteStickerSize, null);
    const note = stickerBounds(StickerKind.NOTE, { x: 0, y: 0 }, noteStickerSize, null);

    expect(event.y + event.height).toBeGreaterThan(200);
    expect(note.width).toBeGreaterThan(task.width);
    expect(note.height).toBeGreaterThan(task.height);
  });

  it("holds a picture's sticker as it's turned", () => {
    const task = stickerBounds(StickerKind.TASK, { x: 0, y: 0 }, noteStickerSize, null);
    const picture = stickerBounds(StickerKind.IMAGE, { x: 0, y: 0 }, noteStickerSize, null);

    expect(picture.width).toBeGreaterThan(task.width);
    expect(picture.height).toBeGreaterThan(task.height);
  });
});

describe("Stacked ink, text and stickers", () => {
  const across = { from: { x: 20, y: 60 }, to: { x: 300, y: 60 } };

  it("draws a scribble written after a sticker over it", async () => {
    const stickers = [sticker("card", 1)];
    const stacking = stackOf({ stickers, strokes: [stroke("over", 2, across.from, across.to)] });

    await expectToMatchGoldenImage(
      "stacking-ink-over-sticker",
      <StackedPage stacking={stacking} stickers={stickers} />,
      page,
    );
  });

  it("draws a sticker placed after a scribble over it, and text typed after both over them", async () => {
    const stickers = [sticker("card", 2)];
    const stacking = stackOf({
      stickers,
      strokes: [stroke("under", 1, across.from, across.to)],
      text: [textGroup("note", 3, { x: 80, y: 66 }, "On top of it all")],
    });

    await expectToMatchGoldenImage(
      "stacking-sticker-over-ink",
      <StackedPage stacking={stacking} stickers={stickers} />,
      page,
    );
  });

  it("draws text being moved where it's dragged to", async () => {
    const text = textGroup("note", 1, { x: 20, y: 20 }, "Moved along");

    await expectToMatchGoldenImage(
      "stacking-text-moved",
      <PageDrawing size={page}>
        <StackedDrawing skia={Skia} drawn={[{ text, by: { x: 120, y: 60 } }]} page={page} />
      </PageDrawing>,
      page,
    );
  });

  it("brings a moved sticker over the ink written after it was first placed", async () => {
    const before = [sticker("card", 1)];
    const strokes = [stroke("over", 2, across.from, across.to)];
    const moved = [sticker("card", 3, { x: 60, y: 50 })];

    expect(stackOf({ stickers: before, strokes }).levelOf.get("stroke over")).toBe(2);
    await expectToMatchGoldenImage(
      "stacking-moved-sticker",
      <StackedPage stacking={stackOf({ stickers: moved, strokes })} stickers={moved} />,
      page,
    );
  });
});
