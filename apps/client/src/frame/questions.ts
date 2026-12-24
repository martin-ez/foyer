import { Store } from "./store";

/** A question before something that can't be undone: `words` say what would happen, `stay` keeps
 *  everything as it is, and `go` goes ahead. */
export type Question = {
  title: string;
  words: string;
  stay: string;
  go: { title: string; onPress: () => void };
};

/** The question over everything else, or null when nothing is being asked. */
export const question = new Store<Question | null>(null);

/** Asks something before it's done. */
export function ask(asked: Question) {
  question.set(asked);
}
