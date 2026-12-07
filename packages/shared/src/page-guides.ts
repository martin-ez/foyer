/** The guides an item's page can have printed under its ink, by the names they're stored under. */
export const pageGuides = ["blank", "dots", "grid", "lines"] as const;

/** The name of a page's guides. */
export type PageGuides = (typeof pageGuides)[number];

/** Whether `name` names a page's guides. */
export function isPageGuides(name: string): name is PageGuides {
  return (pageGuides as readonly string[]).includes(name);
}

/** The guides a page stored as `name` is drawn with: blank for a name this code doesn't know, or
 *  for none. */
export function guidesNamed(name: string): PageGuides {
  return isPageGuides(name) ? name : "blank";
}
