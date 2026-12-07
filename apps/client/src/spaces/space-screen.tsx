import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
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

function SpaceScreen({ spaceId, note }: { spaceId: string; note?: string }) {
  const [showing, setShowing] = useState<"list" | "notebook">(note ? "notebook" : "list");
  const [notebookOpened, setNotebookOpened] = useState(showing === "notebook");
  const [openings, setOpenings] = useState(0);
  const [askedNote, setAskedNote] = useState(note);
  if (note !== askedNote) {
    setAskedNote(note);
    if (note) setShowing("notebook");
  }
  if (showing === "notebook" && !notebookOpened) setNotebookOpened(true);
  const showNotebook = () => {
    setOpenings(openings + 1);
    setShowing("notebook");
  };

  return (
    <>
      <KeptWhileHidden shown={showing === "list"}>
        <TasksScreen spaceId={spaceId} onShowNotebook={showNotebook} />
      </KeptWhileHidden>
      {notebookOpened || showing === "notebook" ? (
        <KeptWhileHidden shown={showing === "notebook"}>
          <NotebookScreen
            key={openings}
            spaceId={spaceId}
            openNoteId={note}
            onOpened={() => router.setParams({ note: undefined })}
            onHide={() => setShowing("list")}
          />
        </KeptWhileHidden>
      ) : null}
    </>
  );
}

function useAskedFor(): { note?: string } {
  const { note } = useLocalSearchParams<{ note?: string }>();
  return note ? { note } : {};
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  line: text.message,
});
