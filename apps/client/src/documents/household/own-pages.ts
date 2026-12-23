import type { PageFacts } from "../frame/library";
import type { Trail } from "../frame/trail";
import { notSentFacts, wayToNotSent } from "../not-sent/page";
import { settingsFacts, wayInSettings } from "../settings/pages";

/** What the frame needs to know of a page Foyer has of its own, such as Settings, or null for any
 *  other page. */
export function ownPageFacts(id: string): PageFacts | null {
  return settingsFacts(id) ?? notSentFacts(id);
}

/** The way to a page Foyer has of its own, or null for any other page. */
export function wayToOwnPage(id: string): Trail | null {
  return wayInSettings(id) ?? wayToNotSent(id);
}
