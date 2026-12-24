import { useEffect } from "react";
import { wholePage } from "../frame/whole-page";
import { useEditor } from "./editor-context";

/** Whether a key takes back the last thing someone did: Ctrl Z, or ⌘Z. */
export function isUndo({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean {
  return (ctrlKey || metaKey) && !altKey && !shiftKey && key.toLowerCase() === "z";
}

/** Takes back the last thing someone did with Ctrl Z, or ⌘Z, while no field has the caret. */
export function useUndoKey() {
  const editor = useEditor();
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const { target } = event;
      const isField = target instanceof Element && target.matches("input, textarea");
      if (event.defaultPrevented || isField || !isUndo(event)) return;
      event.preventDefault();
      editor.takeBack();
    };
    const page = wholePage();
    page?.addEventListener("keydown", press);
    return () => page?.removeEventListener("keydown", press);
  }, [editor]);
}
