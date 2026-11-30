import { router, useLocalSearchParams } from "expo-router";
import { NotebookScreen } from "../../notebook/notebook-screen";

export default function Notebook() {
  const { note } = useLocalSearchParams<{ note?: string }>();
  return (
    <NotebookScreen openNoteId={note} onOpened={() => router.setParams({ note: undefined })} />
  );
}
