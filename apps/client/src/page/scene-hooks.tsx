import { decodeSamples, readStrokeFixture, redrawnAt } from "@foyer/shared";
import { strokeFixtures } from "@foyer/shared/stroke-fixtures";
import { useEffect, useMemo, useRef } from "react";
import { Platform, StyleSheet, Text } from "react-native";
import { unseen } from "../design/styles";
import { writtenOn } from "../ink/ink-from";
import { inkColours, type PencilChoice, usePencilChoice } from "../ink/pencil-choice";
import { handleDevLink } from "../shell/dev-links";
import { useHousehold } from "../shell/household";
import { setTestHooks } from "../shell/test-hooks";
import type { OpenPage } from "./open-page";
import { pageIdOf } from "./open-page";
import type { PageInBox } from "./page-in-box";
import { sceneOf } from "./scene";

/** Lets checks read the open page and what the Pencil does, and add stroke fixtures as it writes
 *  them: as `window.foyerTest` on the web, and through `foyer://dev/add-strokes?fixture=<name>` and
 *  the elements `scene` and `pencil` on the iPad. Load it only behind `__DEV__`. */
export function SceneHooks({
  page,
  inBoxes = noBoxes,
}: {
  page: OpenPage;
  inBoxes?: readonly PageInBox[];
}) {
  const { state, sync } = useHousehold();
  const { pages, items, stickers, strokes } = state;
  const shownAsText = Platform.OS !== "web";
  const scene = useMemo(
    () => (shownAsText ? sceneOf(page, { pages, items, stickers, strokes }) : null),
    [shownAsText, page, pages, items, stickers, strokes],
  );
  const [pencil] = usePencilChoice();
  const shown = useRef(page);
  shown.current = page;
  const pageId = pageIdOf(page);

  useEffect(() => {
    const addStrokes = (fixture: unknown) => {
      const added = readStrokeFixture(fixture);
      const at = redrawnAt(added, Date.now());
      return added.map((stroke, index) => {
        const decoded = decodeSamples(stroke.samples);
        const written = writtenOn(pageId, inBoxes, decoded);
        const samples = written.samples === decoded ? stroke.samples : written.samples;
        const drawnAt = at[index] ?? stroke.drawnAt;
        return sync.addStroke(written.pageId, { ...stroke, samples, drawnAt });
      });
    };
    const scene = () => sceneOf(shown.current, sync.getState());
    const unset = setTestHooks({ scene, addStrokes });
    const unhandle = handleDevLink("add-strokes", (params) => {
      const name = params.get("fixture") ?? "";
      const fixture = strokeFixtures[name];
      if (fixture) addStrokes(fixture);
      else console.error(`There's no stroke fixture named "${name}".`);
    });
    return () => {
      unset();
      unhandle();
    };
  }, [sync, pageId, inBoxes]);

  if (!scene) return null;
  return (
    <>
      <Text testID="scene" numberOfLines={1} style={styles.scene}>
        {JSON.stringify(scene)}
      </Text>
      <Text testID="pencil" numberOfLines={1} style={styles.pencil}>
        {pencilChosen(pencil)}
      </Text>
    </>
  );
}

function pencilChosen({ tool, colour, mouseDraws }: PencilChoice): string {
  const ink = inkColours.find((each) => each.colour === colour)?.name.toLowerCase() ?? colour;
  return `tool=${tool} ink=${ink} mouse=${mouseDraws ? 1 : 0}`;
}

const noBoxes: readonly PageInBox[] = [];

const styles = StyleSheet.create({
  scene: { ...unseen, position: "absolute", left: 0, right: 0, bottom: 0, height: 2 },
  pencil: { ...unseen, position: "absolute", left: 0, right: 0, bottom: 2, height: 2 },
});
