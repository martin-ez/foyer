import { Code } from "@connectrpc/connect";
import {
  addPictureAfter,
  addRows,
  type ChangeValue,
  change,
  changeTick,
  itemsLinkedIn,
  moveRows,
  moveRowsToEnd,
  movesAlong,
  rowsFromMarkdown,
  textFromMarkdown,
  textProblem,
  turnIntoItem,
} from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import type { LineService } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import {
  type Line,
  LineKind as StoredLineKind,
} from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Done } from "../connection-actions";
import type { MemberView } from "../member-view";
import { noRoomForPictures, uploadedSize } from "../pictures";
import { actionIdOf, describeAction } from "./action-answers";
import { type Answers, CallRefusal } from "./answering";
import { idsAsked, isShared, placeFor, placeName } from "./asked-place";
import { describeItem, describeLine, describePlace } from "./describing";
import { lineWith, refuseBudget } from "./finding";
import { rowsIn } from "./item-writing";
import { counted, nameOf } from "./naming";

type Writing = Omit<Answers<typeof LineService>, "getPicture">;

/** The most lines, and characters in all, that a call can write at once. */
export const mostWritten = { lines: 500, characters: 100_000 };

/** How the household answers the calls of `LineService` that change something. */
export const lineWriting: Writing = {
  add(asked, { actions }) {
    const written = rowsAsked(asked.markdown);
    const done = actions.do(actionIdOf(asked.actionId), (doing) => {
      const place = placeFor(doing.view, asked);
      for (const { text } of written) refuseLinksToNothing(doing.view, text);
      const { ids, changes } = addRows(place.document, written, place.after);
      doing.make(changes);
      const isDone = new Set(ids.filter((_, index) => written[index]?.done));
      const { view } = doing;
      doing.make(
        [...isDone].flatMap((id): ChangeValue[] => {
          const item = view.item(id);
          return item ? [changeTick(id, view.occurrenceOf(item), true, view.clock.today)] : [];
        }),
      );
      return { what: `Added ${whatIsWritten(doing.view, ids)} to ${placeName(place)}`, about: ids };
    });
    return { ...describeAction(done.action), ...rowsWithPlace(done) };
  },

  uploadPicture(upload, { keepPicture }) {
    const uploaded = keepPicture(upload);
    if (uploaded === "full") throw new CallRefusal(Code.ResourceExhausted, noRoomForPictures);
    if (uploaded === "uploaded") return {};
    throw new CallRefusal(Code.InvalidArgument, uploaded.refused);
  },

  addPicture(asked, { actions, storage, member }) {
    const { pictureId } = asked;
    const caption = textFromMarkdown(asked.caption.trim());
    const problem = /[\n\r]/.test(caption) ? "A caption is one line." : textProblem(caption);
    if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
    const done = actions.do(actionIdOf(asked.actionId), (doing) => {
      const size = uploadedSize(storage.sql, member.id, pictureId);
      if (!size) {
        throw new CallRefusal(Code.NotFound, `You uploaded no picture with the id “${pictureId}”.`);
      }
      refuseLinksToNothing(doing.view, caption);
      const place = placeFor(doing.view, asked);
      const added = { picture: { pictureId, ...size }, caption };
      const { id, changes } = addPictureAfter(place.document, added, place.after);
      doing.make(changes);
      return { what: `Added a picture to ${placeName(place)}`, about: [id] };
    });
    const [id = ""] = done.about;
    const line = done.view.line(id);
    const { in: place, shared } = rowsWithPlace(done);
    return {
      ...describeAction(done.action),
      ...(line ? { line: describeLine(done.view, line) } : {}),
      ...(place ? { in: place, shared } : {}),
    };
  },

  set(asked, { actions }) {
    const ids = idsAsked(asked.ids, "lines");
    const kind = kindAsked(asked.kind);
    const text = textAsked(asked.text, asked.was, ids);
    if (kind === undefined && text === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say what to change.");
    }
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const lines = ids.map((id) => changeable(doing.view, id, { orPicture: kind === undefined }));
      const what = `Changed ${named(doing.view, lines, "in")}`;
      for (const line of lines) {
        if (text === "" && !line.picture) {
          throw new CallRefusal(
            Code.InvalidArgument,
            "It needs words. To take it away, delete it.",
          );
        }
        if (text !== undefined && line.text !== text) {
          refuseLinksToNothing(doing.view, text);
          refuseHiddenLinks(doing.view, line);
          const isAsRead = isWhatItSays(doing.view, line, asked.was ?? "");
          const now = describeLine(doing.view, line).text;
          doing.make([change({ case: "lineSetText", value: { lineId: line.id, text } })]);
          if (!isAsRead) {
            throw new CallRefusal(
              Code.FailedPrecondition,
              `It has changed since you read it. Now it says: ${now || "nothing"}`,
            );
          }
        }
        if (kind !== undefined && line.kind !== kind) {
          doing.make([change({ case: "lineSetKind", value: { lineId: line.id, kind } })]);
        }
      }
      return { what, about: ids };
    });
    return {
      ...describeAction(action),
      lines: about.flatMap((id) => {
        const line = view.line(id);
        return line ? [describeLine(view, line)] : [];
      }),
    };
  },

  convert({ actionId, ids: asked, task }, { actions }) {
    const ids = idsAsked(asked, "lines");
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const lines = ids.map((id) => changeable(doing.view, id));
      const what = `Made ${named(doing.view, lines, "in")} ${intoWords(task, lines.length)}`;
      doing.make(lines.flatMap((line) => turnIntoItem(line, task)));
      return { what, about: ids };
    });
    return {
      ...describeAction(action),
      items: about.flatMap((id) => {
        const item = view.item(id);
        return item ? [describeItem(view, item)] : [];
      }),
    };
  },

  move(asked, { actions }) {
    const ids = idsAsked(asked.ids, "lines");
    if (asked.in.trim() === "" && asked.beside.case === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say where to move it.");
    }
    const done = actions.do(actionIdOf(asked.actionId), (doing) => {
      const { view } = doing;
      const lines = ids.map((id) => changeable(view, id, { orPicture: true }));
      const along = lines.flatMap(({ id, parentId }) => movesAlong(view.rowsIn(parentId), id));
      const moved = [...new Set(along)];
      const place = placeFor(view, asked, moved);
      const { document, parent, after } = place;
      const stayed = lines.every(({ parentId }) => parentId === parent.id);
      const what = `Moved ${whatIsWritten(view, moved)} ${stayed ? "in" : "to"} ${placeName(place)}`;
      doing.make(
        after === undefined ? moveRowsToEnd(document, moved) : moveRows(document, moved, after),
      );
      return { what, about: moved };
    });
    return { ...describeAction(done.action), ...rowsWithPlace(done) };
  },

  delete({ actionId, ids: asked }, { actions }) {
    const ids = idsAsked(asked, "lines");
    const { action } = actions.do(actionIdOf(actionId), (doing) => {
      const { view } = doing;
      const lines = ids.map((id) => changeable(view, id, { orPicture: true }));
      const what = `Deleted ${named(view, lines, "from")}`;
      doing.make(ids.map((id) => change({ case: "delete", value: { id } })));
      return { what, about: [] };
    });
    return describeAction(action);
  },
};

function rowsAsked(markdown: string) {
  if (markdown.length > mostWritten.characters) {
    const most = mostWritten.characters.toLocaleString("en");
    throw new CallRefusal(
      Code.InvalidArgument,
      `One call can write ${most} characters at most. Write it in parts.`,
    );
  }
  const rows = rowsFromMarkdown(markdown);
  if (rows.length === 0) throw new CallRefusal(Code.InvalidArgument, "There's nothing to write.");
  if (rows.length > mostWritten.lines) {
    throw new CallRefusal(
      Code.InvalidArgument,
      `One call can write ${mostWritten.lines} lines at most. Write it in parts.`,
    );
  }
  for (const { text } of rows) {
    const problem = textProblem(text);
    if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
  }
  return rows;
}

function textAsked(
  text: string | undefined,
  was: string | undefined,
  ids: readonly string[],
): string | undefined {
  if (text === undefined) return undefined;
  const problem =
    ids.length > 1
      ? "Only one line at a time can get other words."
      : was === undefined
        ? "Say the words it had when you read it too."
        : /[\n\r]/.test(text.trim())
          ? "These are several lines, and one line can say only one. Add the others."
          : textProblem(textFromMarkdown(text.trim()));
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
  return textFromMarkdown(text.trim());
}

function kindAsked(kind: LineKind) {
  switch (kind) {
    case LineKind.UNSPECIFIED:
      return undefined;
    case LineKind.TEXT:
      return StoredLineKind.TEXT;
    case LineKind.HEADING:
      return StoredLineKind.HEADING;
    case LineKind.SMALL_HEADING:
      return StoredLineKind.SMALL_HEADING;
    case LineKind.BULLET:
      return StoredLineKind.BULLET;
    case LineKind.NUMBER:
      return StoredLineKind.NUMBER;
    default:
      throw new CallRefusal(Code.InvalidArgument, "A line can't become that.");
  }
}

function changeable(view: MemberView, id: string, { orPicture = false } = {}): Line {
  const line = lineWith(view, id);
  const parent = view.item(line.parentId);
  if (parent) refuseBudget(parent);
  if (orPicture || line.kind !== StoredLineKind.PICTURE) return line;
  throw new CallRefusal(
    Code.FailedPrecondition,
    `${nameOf(view, line)} is a picture, so only what it says under it can change.`,
  );
}

/** Whether a line says what a call read there, as it was shown or with its links' ids. */
export function isWhatItSays(view: MemberView, line: Line, was: string): boolean {
  const read = was.trim();
  return read === describeLine(view, line).text?.trim() || textFromMarkdown(read) === line.text;
}

/** Refuses words with a link to something the member can't see. */
export function refuseLinksToNothing(view: MemberView, text: string): void {
  for (const id of itemsLinkedIn(text)) {
    if (view.item(id) || view.line(id)) continue;
    throw new CallRefusal(
      Code.InvalidArgument,
      `A link leads to “item:${id}”, but nothing you can see has that id.`,
    );
  }
}

function refuseHiddenLinks(view: MemberView, line: Line): void {
  if (itemsLinkedIn(line.text).every((id) => view.item(id))) return;
  throw new CallRefusal(
    Code.FailedPrecondition,
    "It links to something you can't see, and that link would be lost. Write a line beside it instead.",
  );
}

function intoWords(task: boolean, count: number): string {
  if (task) return count === 1 ? "a task" : "tasks";
  return count === 1 ? "a page" : "pages";
}

function named(view: MemberView, lines: readonly Line[], which: "in" | "from"): string {
  const [first] = lines;
  if (!first) return "nothing";
  if (lines.length === 1) return nameOf(view, first);
  const parent = view.item(first.parentId);
  const count = counted(lines.length, "line");
  const isInOne = parent && lines.every(({ parentId }) => parentId === parent.id);
  return isInOne ? `${count} ${which} ${placeName({ parent })}` : count;
}

function whatIsWritten(view: MemberView, ids: readonly string[]): string {
  const things = ids.flatMap((id) => view.item(id) ?? view.line(id) ?? []);
  const [only] = things;
  if (things.length === 1 && only) return nameOf(view, only);
  const areTasks = things.every((thing) => "title" in thing && thing.task);
  return counted(ids.length, areTasks ? "task" : "line");
}

function rowsWithPlace({ about, view }: Done) {
  const rows = rowsIn(view, about);
  const first = about.map((id) => view.item(id) ?? view.line(id)).find((thing) => thing);
  const parent = first && view.item(first.parentId);
  if (!parent) return { rows };
  return { rows, in: describePlace(parent), shared: isShared(view, parent) };
}
