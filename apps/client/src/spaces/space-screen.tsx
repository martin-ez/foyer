import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { text } from "../design/styles";
import { NotebookScreen } from "../notebook/notebook-screen";
import { KeptWhileHidden } from "../shell/in-front";
import { TitleRow } from "../shell/title-row";
import { TasksScreen } from "../tasks/tasks-screen";

/** The views of the spaces opened at their own addresses, each kept with its state while another
 *  is shown, showing the space `spaceId`'s. */
export function SpacesKeptOpen({ spaceId }: { spaceId: string }) {
  const [opened, setOpened] = useState<readonly string[]>([spaceId]);
  if (!opened.includes(spaceId)) setOpened([...opened, spaceId]);
  const asked = useAskedFor();
  return (
    <>
      {(opened.includes(spaceId) ? opened : [...opened, spaceId]).map((id) => (
        <KeptWhileHidden key={id} shown={id === spaceId}>
          <SpaceScreen spaceId={id} {...(id === spaceId ? asked : {})} />
        </KeptWhileHidden>
      ))}
    </>
  );
}

/** The Inbox's view, once the household has said which space it is. */
export function InboxKeptOpen({ inboxId }: { inboxId: string | undefined }) {
  const asked = useAskedFor();
  if (!inboxId) {
    return (
      <View style={styles.fill}>
        <TitleRow title="Inbox" />
        <View style={styles.empty}>
          <Text style={styles.line}>Waiting for the household's spaces…</Text>
        </View>
      </View>
    );
  }
  return <SpaceScreen spaceId={inboxId} {...asked} />;
}

/** A space's view, the Inbox's too: its page with its tasks, or its notebook, opening the note
 *  `note` or the page `page` when the address asks for them. */
function SpaceScreen({ spaceId, note, page }: { spaceId: string; note?: string; page?: number }) {
  const [showing, setShowing] = useState<"page" | "notebook">(note ? "notebook" : "page");
  const [notebookOpened, setNotebookOpened] = useState(showing === "notebook");
  const [askedNote, setAskedNote] = useState(note);
  if (note !== askedNote) {
    setAskedNote(note);
    if (note) setShowing("notebook");
  }
  if (showing === "notebook" && !notebookOpened) setNotebookOpened(true);

  return (
    <>
      <KeptWhileHidden shown={showing === "page"}>
        <TasksScreen spaceId={spaceId} page={page} onShowNotebook={() => setShowing("notebook")} />
      </KeptWhileHidden>
      {notebookOpened || showing === "notebook" ? (
        <KeptWhileHidden shown={showing === "notebook"}>
          <NotebookScreen
            spaceId={spaceId}
            openNoteId={note}
            onOpened={() => router.setParams({ note: undefined })}
            onHide={() => setShowing("page")}
          />
        </KeptWhileHidden>
      ) : null}
    </>
  );
}

/** What the address asks a space's view to open: a note, or a page by its number, each forgotten
 *  from the address once it's opened. */
function useAskedFor(): { note?: string; page?: number } {
  const { note, page } = useLocalSearchParams<{ note?: string; page?: string }>();
  const number = page === undefined ? undefined : Number(page);
  useEffect(() => {
    if (page !== undefined) router.setParams({ page: undefined });
  }, [page]);
  return {
    ...(note ? { note } : {}),
    ...(number !== undefined && Number.isInteger(number) && number > 0 ? { page: number } : {}),
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
});
