import { picturePath } from "@foyer/shared/documents";
import { escaped, plainPage } from "../conversion/plain-page";
import type { Written, WrittenSince } from "./written-since";

/** The page a member reads what was written since the switch on, by the space it's in, or one that
 *  says the household hasn't switched. */
export function writtenSincePage(since: WrittenSince | null): string {
  return plainPage({
    title: "Written since the switch",
    heading: "What was written since the switch",
    content: since ? contentOf(since) : "<p>The household hasn’t switched to the new app.</p>",
    style,
  });
}

function contentOf({ at, wentBackAt, written }: WrittenSince): string {
  const went = wentBackAt === null ? "" : ` The household went back on ${timeOf(wentBackAt)}.`;
  const about = `<p>The household switched to the new app on ${timeOf(at)}.${went}</p>
    <p>Today’s Foyer has none of this. Add again what you want to keep.</p>`;
  if (written.length === 0) return `${about}<p>Nothing was written since.</p>`;
  const spaces = Map.groupBy(written, ({ place, words }) => place[0] ?? words);
  const sections = [...spaces].map(
    ([space, all]) => `<h2>${escaped(space)}</h2><ul>${all.map(itemOf).join("")}</ul>`,
  );
  return about + sections.join("");
}

const said: Record<Written["what"], string> = {
  added: "Added",
  changed: "Changed",
  ticked: "Ticked",
  unticked: "Unticked",
  deleted: "Deleted",
};

function itemOf({ what, words, place, detail, by, pictureId, at }: Written): string {
  const inside = place.slice(1).join(" › ");
  const about = [inside === "" ? "" : `in ${inside}`, detail].filter((part) => part !== "");
  const more = about.length > 0 ? ` <span>${escaped(about.join(", "))}</span>` : "";
  const who = by === "" ? "" : ` by ${escaped(by)}`;
  const picture =
    pictureId === null
      ? ""
      : `<img src="${picturePath(pictureId, "picture")}" alt="" loading="lazy">`;
  return `<li>${said[what]} <b>${escaped(words)}</b>${more}
    <small>${timeOf(at)}${who}</small>${picture}</li>`;
}

function timeOf(at: number): string {
  return `${new Date(at).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

const style = `
  ul { list-style: none; padding: 0; }
  li { margin: 0; padding: .6rem 0; border-bottom: 1px solid #ddd6c8; overflow-wrap: anywhere; }
  small { display: block; color: #5c564a; }
  img { display: block; max-width: 100%; max-height: 24rem; margin-top: .5rem; }
`;
