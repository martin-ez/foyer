import type { Holding } from "./holding";
import type { Place } from "./landing";
import { type PageRows, placeUnder } from "./place-under";

const nothingHeld = { ids: [], wereInside: false, hasHeading: false };

/** Lets files dragged from outside Foyer drop between the rows of a page, until what it gives is
 *  called. Elsewhere on the screen, and on a page that takes no pictures, nothing happens to them. */
export function followDrops(
  page: PageRows,
  { over, dropping }: Holding,
  drop: (place: Place, files: File[]) => void,
): () => void {
  const has = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes("Files") === true;
  const takesPictures = !page.paper.onlyWords && !page.paper.rules;
  const isHere = ({ target }: DragEvent) =>
    takesPictures && target instanceof Node && page.parts.scroll?.contains(target) === true;
  const leave = () => {
    if (dropping.get() !== page.paper) return;
    dropping.set(null);
    over.set(null);
  };
  const drag = (event: DragEvent) => {
    if (!has(event)) return;
    event.preventDefault();
    if (!isHere(event)) return leave();
    const place = placeUnder(page, nothingHeld, { y: event.clientY, across: 0 });
    dropping.set(page.paper);
    const now = over.get();
    if (JSON.stringify(now) !== JSON.stringify(place && { place })) over.set(place && { place });
  };
  const dropped = (event: DragEvent) => {
    if (!has(event)) return;
    event.preventDefault();
    const now = over.get();
    const isOurs = dropping.get() === page.paper;
    leave();
    if (isOurs && now && "place" in now) drop(now.place, [...(event.dataTransfer?.files ?? [])]);
  };
  const gone = ({ relatedTarget }: DragEvent) => {
    if (relatedTarget === null) leave();
  };
  window.addEventListener("dragover", drag);
  window.addEventListener("drop", dropped);
  window.addEventListener("dragleave", gone);
  return () => {
    leave();
    window.removeEventListener("dragover", drag);
    window.removeEventListener("drop", dropped);
    window.removeEventListener("dragleave", gone);
  };
}
