import { holdScreen, showScreen } from "../../../modules/documents";
import { tagOf } from "../ipad/elements";

/** Keeps the screen looking as it does until all that's written on the page by the end of this task
 *  shows, and what the timers it sets do at once, since React Native may show that over more than
 *  one frame. `on` is any view on it. */
export function keepStill(on: HTMLElement): void {
  holdScreen(tagOf(on));
  setTimeout(() => setTimeout(showScreen));
}
