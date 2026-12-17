/** What a development link asks for: what follows `foyer://dev/`, such as `add-strokes`. */
export type DevLink = "add-strokes" | "cards" | "delay-handoff" | "pencil" | "sign-in" | "zoom";

type Handler = (params: URLSearchParams) => void;

const handlers = new Map<DevLink, readonly Handler[]>();
const waiting = new Map<DevLink, URLSearchParams>();
const links: readonly string[] = [
  "add-strokes",
  "cards",
  "delay-handoff",
  "pencil",
  "sign-in",
  "zoom",
] satisfies DevLink[];

/** Follows a link into the iPad app's development builds, such as
 *  `foyer://dev/add-strokes?fixture=circle-and-scribble`, and says whether it was one. A link that
 *  comes before anything handles it waits for its handler. */
export function followDevLink(address: string): boolean {
  const [path = "", query = ""] = address.replace(/^foyer:\/\//, "").split("?");
  const link = /^\/*dev\/([a-z-]+)\/?$/.exec(path)?.[1];
  if (!link || !links.includes(link)) return false;
  const params = new URLSearchParams(query);
  const handler = handlers.get(link as DevLink)?.at(-1);
  if (handler) handler(params);
  else waiting.set(link as DevLink, params);
  return true;
}

/** Handles a development link until the returned function is called, starting with one that came
 *  before. While several handle the same link, such as the Pencil's on a page and on one opened in
 *  front of it, the last does, then the one before once it stops. */
export function handleDevLink(link: DevLink, handler: Handler): () => void {
  handlers.set(link, [...(handlers.get(link) ?? []), handler]);
  const params = waiting.get(link);
  waiting.delete(link);
  if (params) handler(params);
  return () => {
    handlers.set(
      link,
      (handlers.get(link) ?? []).filter((each) => each !== handler),
    );
  };
}
