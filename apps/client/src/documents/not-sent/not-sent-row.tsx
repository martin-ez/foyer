import { PageRow } from "../frame/page-row";
import { useStore } from "../frame/store";
import { notSent, notSentWords } from "./not-sent";
import { notSentId } from "./page";

/** The way from Today to what this device never sent before the switch, or nothing once it's all
 *  ticked off. */
export function NotSentRow() {
  const ticked = useStore(notSent.ticked);
  const left = useStore(notSent.all).filter(({ id }) => !ticked.has(id));
  const words = notSentWords(left.length);
  return words && <PageRow id={notSentId} name={words} />;
}
