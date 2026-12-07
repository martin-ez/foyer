import { Text } from "react-native";
import { Button } from "../design/buttons";
import { text, useLayout } from "../design/styles";
import { BringListBack } from "../page/page-bar";
import { PageBesideList } from "../page/page-beside-list";
import { Arrows, TitleRow } from "../shell/title-row";
import type { Notebook } from "./use-notebook";

/** A space's `notebook` on its own, as a phone opens it from its space: its title, its tools and
 *  the page it's open on. `onHide` goes back to the space. */
export function NotebookOnItsOwn({ notebook, onHide }: { notebook: Notebook; onHide: () => void }) {
  return (
    <PageBesideList
      kind="notebook"
      beside={false}
      title={<NotebookTitle notebook={notebook} onHide={onHide} />}
      list={notebook.tools}
      page={notebook.size}
      spread={false}
      onSpread={() => {}}
    >
      {notebook.page}
    </PageBesideList>
  );
}

/** The title row of a space's `notebook` shown on its own: its name, where the page is and the
 *  arrows that turn it, with the button that brings the list back while the notebook has the
 *  whole width, `onBringListBack`, or else `onHide`'s, which hides it. */
export function NotebookTitle({
  notebook,
  onBringListBack,
  onHide,
}: {
  notebook: Notebook;
  onBringListBack?: () => void;
  onHide?: () => void;
}) {
  const { wide } = useLayout();
  return (
    <TitleRow
      title={`${notebook.name} notebook`}
      before={
        onBringListBack ? <BringListBack kind="notebook" onPress={onBringListBack} /> : undefined
      }
    >
      {wide && notebook.where ? <Text style={text.subtitle}>{notebook.where}</Text> : null}
      <Arrows unit="page" {...notebook.turning} />
      {onHide ? <Button title="Hide notebook" onPress={onHide} /> : null}
    </TitleRow>
  );
}
