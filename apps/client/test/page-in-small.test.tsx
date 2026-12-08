import { a4Portrait, fixtureStrokeAsStroke, readStrokeFixture } from "@foyer/shared";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { strokeFixtures } from "@foyer/shared/stroke-fixtures";
import { Group } from "react-native-skia";
import { describe, it } from "vitest";
import { sizes } from "../src/design/tokens";
import { notebookRuling } from "../src/page/notebook-ruling";
import { PageInSmall } from "../src/page/page-in-small";
import { layOutGroup } from "../src/text/text-layout";
import { expectToMatchGoldenImage } from "./golden-image";
import { textFonts } from "./text-fonts";

const { Skia, fonts } = textFonts();

const pageId = "item:note";

const sentence = readStrokeFixture(strokeFixtures["handwritten-sentence"]).map((recorded, index) =>
  fixtureStrokeAsStroke(recorded, {
    id: `stroke-${String(index).padStart(3, "0")}`,
    pageId,
    drawnBy: "",
  }),
);

const list = layOutGroup(
  Skia,
  fonts,
  { id: "list", pageId, x: 48, y: 150, width: 300 } as TextGroup,
  ["# Guest ideas", "- Ana and the kids", "- Cleo"].map(
    (markdown, index) => ({ id: `b${index}`, markdown }) as TextBlock,
  ),
);

const slip = sizes.sticker.slip;

const shown = { width: 54, height: slip.page - 2 };

const pixelsPerPoint = 3;

describe("PageInSmall", () => {
  it("draws a note's first page small, fitted by its width from its top, with its guides, its text and its ink widened to show", async () => {
    const drawing = (
      <Group transform={[{ scale: pixelsPerPoint }]}>
        <PageInSmall
          skia={Skia}
          size={a4Portrait}
          ruling={notebookRuling("lines", a4Portrait)}
          text={[list]}
          strokes={sentence}
          width={shown.width}
          widen={slip.ink}
        />
      </Group>
    );
    await expectToMatchGoldenImage("note-page-in-small", drawing, {
      width: shown.width * pixelsPerPoint,
      height: shown.height * pixelsPerPoint,
    });
  });
});
