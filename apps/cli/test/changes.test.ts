import { fromBinary } from "@bufbuild/protobuf";
import { isId, pictureLimits } from "@foyer/shared";
import { UploadPictureRequestSchema } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { describe, expect, it } from "vitest";
import type { JpegMade, Surroundings } from "../src/surroundings.ts";
import { Computer } from "./computer.ts";

type Asked = { method: string; request: Record<string, unknown> };

const connectionDrops = null;

function computerAnsweredInTurn(...answers: (object | typeof connectionDrops)[]) {
  const asked: Asked[] = [];
  const waited: number[] = [];
  const computer = new Computer({
    installedFrom: "https://foyer.example",
    fetch: async (url, { body }) => {
      asked.push({
        method: url.split("foyer.api.v1.")[1] ?? "",
        request: JSON.parse(String(body)),
      });
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      if (!answer) throw new Error("dropped");
      return Response.json(answer, { status: "code" in answer ? 400 : 200 });
    },
    wait: async (seconds) => {
      waited.push(seconds);
    },
  });
  const requests = () => asked.map(({ request: { actionId: _, ...request } }) => request);
  return { computer, asked, requests, waited };
}

const action = { id: "a1", at: "2026-12-02T09:30:00Z", what: "Ticked “Milk”" };

describe("a command that changes something", () => {
  it("is one action with an id of its own", async () => {
    const { computer, asked } = computerAnsweredInTurn({ action });
    await computer.run("foyer item tick 1 2");
    await computer.run("foyer item tick 1 2");
    const [one, other] = asked.map(({ request }) => String(request.actionId));
    expect(isId(one ?? "") && isId(other ?? "")).toBe(true);
    expect(one).not.toBe(other);
  });

  it("is sent again as the same action when the connection drops", async () => {
    const { computer, asked, waited } = computerAnsweredInTurn(
      connectionDrops,
      { code: "unavailable", message: "Foyer is starting again." },
      { action },
    );
    const { code, written } = await computer.run("foyer item tick 1");
    expect(code).toBe(0);
    expect(written).toBe("Ticked “Milk”.\nTake it back with foyer history undo a1\n");
    expect(asked).toHaveLength(3);
    expect(new Set(asked.map(({ request }) => request.actionId)).size).toBe(1);
    expect(waited).toHaveLength(2);
  });

  it.each([
    [connectionDrops, "Foyer can't be reached at https://foyer.example. Check the connection."],
    [{ code: "unavailable", message: "Foyer is starting again." }, "Foyer is starting again."],
  ])("says that it may have been done when it's never answered: %j", async (answer, why) => {
    const { computer, asked } = computerAnsweredInTurn(answer);
    const { code, written } = await computer.run("foyer item delete 1");
    expect(code).toBe(6);
    expect(written).toBe(
      `foyer: ${why} It may have been done all the same, so look at what was done before you try again.\nRun next: foyer history list\n`,
    );
    expect(asked).toHaveLength(3);
  });

  it("isn't sent again when it's refused", async () => {
    const { computer, asked } = computerAnsweredInTurn({
      code: "failed_precondition",
      message: "No.",
    });
    expect((await computer.run("foyer item set 1 --task")).code).toBe(4);
    expect(asked).toHaveLength(1);
  });

  it("says when it changed nothing", async () => {
    const { computer } = computerAnsweredInTurn({ items: [{ id: "1", title: "Milk" }] });
    const { printed } = await computer.run("foyer item tick 1");
    expect(printed).toContain("Nothing changed, since it was like that already.");
  });

  it.each([
    ["foyer item add Milk --in Attic", "not_found", 4, "foyer space list"],
    ["foyer item add Milk --date soon", "invalid_argument", 2, "foyer item add --help"],
    ["foyer item set 1 --task", "not_found", 4, "foyer item search --help"],
    ["foyer item set 1 --title A --was B", "failed_precondition", 4, "foyer item show 1"],
    ["foyer item move 1 2 --in Home", "failed_precondition", 4, "foyer item move --help"],
    ["foyer line add Milk --in 1", "failed_precondition", 4, "foyer line add --help"],
    ["foyer line set 1 --text A --was B", "not_found", 4, "foyer item show --help"],
    ["foyer space set Attic --show-done", "not_found", 4, "foyer space list"],
    ["foyer space restore Attic", "not_found", 4, "foyer space list --archived"],
    ["foyer space archive Inbox", "failed_precondition", 4, "foyer space archive --help"],
    ["foyer budget set 1 --amount lots", "invalid_argument", 2, "foyer budget set --help"],
    ["foyer budget set 1 --amount 5", "not_found", 4, "foyer budget show"],
    ["foyer budget set 1 --amount 5 --draft 7", "not_found", 4, "foyer budget draft list"],
    ["foyer budget draft apply 7", "failed_precondition", 4, "foyer budget draft show 7"],
    ["foyer calendar google show Work", "not_found", 4, "foyer calendar google list"],
    ["foyer calendar google connect", "failed_precondition", 4, "foyer calendar google status"],
    [
      ...(["foyer calendar google month --show", "failed_precondition"] as const),
      ...([4, "foyer calendar google status"] as const),
    ],
    ["foyer history undo 1", "not_found", 4, "foyer history list"],
    ["foyer history undo 1", "failed_precondition", 4, "foyer help undo"],
  ])("gives why %s fails with %s, and what to run next", async (line, code, exitCode, next) => {
    const { computer } = computerAnsweredInTurn({ code, message: "Because of this." });
    const { written, ...ran } = await computer.run(line);
    expect({ code: ran.code, written }).toEqual({
      code: exitCode,
      written: `foyer: Because of this.\nRun next: ${next}\n`,
    });
  });
});

const oldFlat = { space: "Old flat" };

describe("what a command asks for", () => {
  it.each([
    [
      "foyer item add Buy oat milk --page --icon milk --after 7",
      { title: "Buy oat milk", page: true, icon: "milk", after: "7" },
    ],
    [
      "foyer item set 1 2 --no-task --no-icon --no-date",
      { ids: ["1", "2"], task: false, icon: "", dating: { noDate: true } },
    ],
    [
      "foyer item set --from 2026-12-08 --time 9:00 --no-repeat 1",
      { ids: ["1"], from: "2026-12-08", dating: { time: "9:00", noRepeat: true } },
    ],
    ['foyer item delete "1 2" 3', { ids: ["1", "2", "3"] }],
    ["foyer line set 1 --kind small-heading", { ids: ["1"], kind: "LINE_KIND_SMALL_HEADING" }],
    ['foyer line set 1 --text "- A" --was=--B', { ids: ["1"], text: "- A", was: "--B" }],
    ["foyer line set 1 --caption A", { ids: ["1"], text: "A", was: "" }],
    ['foyer line set 1 --caption "" --was A', { ids: ["1"], text: "", was: "A" }],
    ["foyer space add Summer trip --colour teal", { name: "Summer trip", colour: "teal" }],
    ["foyer space set Old flat --no-icon --hide-done", { ...oldFlat, icon: "", showDone: false }],
    ["foyer space move Old flat --before Home", { ...oldFlat, before: "Home" }],
    ["foyer space share Old flat", oldFlat],
    ["foyer space archive Old flat", oldFlat],
    ["foyer space restore Old flat", oldFlat],
    ["foyer calendar google hide My team", { calendar: "My team", shown: false }],
    ["foyer calendar google month --show", { shown: true }],
    ["foyer calendar google month --hide", { shown: false }],
    [
      "foyer budget add Rent --kind expense --every half-month --by-hand --draft 7",
      {
        ...{ name: "Rent", kind: "BUDGET_KIND_EXPENSE", byHand: true, draftId: "7" },
        often: "BUDGET_OFTEN_TWICE_MONTHLY",
      },
    ],
    ["foyer budget add Fun --heading --after 1", { name: "Fun", heading: true, after: "1" }],
    [
      'foyer budget set 1 --amount "" --automatic --due 2026-12-24',
      { id: "1", amount: "", byHand: false, due: "2026-12-24" },
    ],
    ["foyer budget move 1 2 --kind debt", { ids: ["1", "2"], kind: "BUDGET_KIND_DEBT" }],
    ["foyer budget delete 1 2 --draft 7", { ids: ["1", "2"], draftId: "7" }],
    ["foyer budget statement add 1 --rate 9.9", { itemId: "1", rate: "9.9" }],
    ["foyer budget draft create A cheaper month", { name: "A cheaper month" }],
    ["foyer budget draft create Back --from 5", { name: "Back", planId: "5" }],
    [
      "foyer budget draft revert 7 --change 1 --statement",
      { id: "7", targetId: "1", onlyStatement: true },
    ],
    ["foyer household paint set --grain 5% --rims 100", { grain: 0.05, rims: 1 }],
  ])("is what was typed: %s", async (line, request) => {
    const { computer, requests } = computerAnsweredInTurn({});
    expect((await computer.run(line)).code).toBe(0);
    expect(requests()).toEqual([request]);
  });

  it.each([
    ['foyer line add "- [ ] Bread" --in 1', "- [ ] Bread"],
    ["foyer line add - Bread --in 1", "- Bread"],
    ['foyer line add --in 1 "-5 degrees outside"', "-5 degrees outside"],
  ])("takes text that starts with a dash: %s", async (line, markdown) => {
    const { computer, requests } = computerAnsweredInTurn({});
    expect((await computer.run(line)).code).toBe(0);
    expect(requests()).toEqual([{ in: "1", markdown }]);
  });

  it.each(["plan.md", "-"])("reads a whole text from %s", async (file) => {
    const { computer, requests } = computerAnsweredInTurn({});
    computer.files.set(file, "# Plan\n- [ ] Bread\n");
    await computer.run(`foyer line add --file ${file} --in 1`);
    expect(requests()).toEqual([{ in: "1", markdown: "# Plan\n- [ ] Bread\n" }]);
  });

  it("says why a file couldn't be read, and asks for nothing", async () => {
    const { computer, asked } = computerAnsweredInTurn({});
    const { code, written } = await computer.run("foyer line add --file plan.md");
    expect(code).toBe(4);
    expect(written).toContain("plan.md couldn't be read: no such file");
    expect(asked).toEqual([]);
  });
});

describe("foyer line add --picture", () => {
  type Sent = { method: string; type: string | undefined; body: string | Uint8Array };

  function computerWithPicture(
    asJpeg: Surroundings["asJpeg"],
    answered = (_: Sent): Response | null => null,
  ) {
    const sent: Sent[] = [];
    const computer = new Computer({
      installedFrom: "https://foyer.example",
      asJpeg,
      fetch: async (url, { headers, body }) => {
        const method = url.split("foyer.api.v1.")[1] ?? "";
        const now = { method, type: headers["Content-Type"], body };
        sent.push(now);
        const answer = answered(now);
        if (answer) return answer;
        return now.type === "application/proto"
          ? new Response("", { headers: { "Content-Type": "application/proto" } })
          : Response.json({ action, line: { id: "l1", kind: "LINE_KIND_PICTURE" }, shared: true });
      },
    });
    computer.files.set("cake.jpg", "a big picture");
    return { computer, sent };
  }

  const uploadIn = ({ body }: Sent) => fromBinary(UploadPictureRequestSchema, body as Uint8Array);

  it("uploads the picture and its thumbnail as the app does, then adds it", async () => {
    const made: JpegMade[] = [];
    const { computer, sent } = computerWithPicture(async (given, how) => {
      made.push(how);
      return new TextEncoder().encode(`${new TextDecoder().decode(given)}, at ${how.longest}`);
    });
    const { code, printed } = await computer.run(
      'foyer line add --picture cake.jpg --caption "Our cake" --in 1',
    );

    expect(code).toBe(0);
    expect(printed).toContain("Seen by everyone in the household.");
    const [uploaded, added] = sent as [Sent, Sent];
    const { pictureId, picture, thumbnail } = uploadIn(uploaded);
    expect(isId(pictureId)).toBe(true);
    const { side } = pictureLimits.picture;
    const whole = `a big picture, at ${side}`;
    expect(new TextDecoder().decode(picture)).toBe(whole);
    expect(new TextDecoder().decode(thumbnail)).toBe(
      `${whole}, at ${pictureLimits.thumbnail.side}`,
    );
    expect(added.method).toBe("LineService/AddPicture");
    const { actionId, ...request } = JSON.parse(String(added.body));
    expect(isId(actionId)).toBe(true);
    expect(request).toEqual({ in: "1", pictureId, caption: "Our cake" });
  });

  it("lowers the quality until the files are small enough to keep", async () => {
    const isTooGood = ({ quality }: JpegMade) => quality > 0.6;
    const bytesFor = ({ longest }: JpegMade) =>
      longest === pictureLimits.picture.side
        ? pictureLimits.picture.bytes
        : pictureLimits.thumbnail.bytes;
    const { computer, sent } = computerWithPicture(
      async (_, how) => new Uint8Array(bytesFor(how) + (isTooGood(how) ? 1 : 0)),
    );
    expect((await computer.run("foyer line add --picture cake.jpg")).code).toBe(0);
    const { picture, thumbnail } = uploadIn(sent[0] as Sent);
    expect(pictureLimits.picture.bytes).toBe(picture.length);
    expect(pictureLimits.thumbnail.bytes).toBe(thumbnail.length);
  });

  it("adds nothing when it can't be made small enough, read or uploaded", async () => {
    const huge = computerWithPicture(async () => new Uint8Array(9_000_000));
    const { code, written } = await huge.computer.run("foyer line add --picture cake.jpg");
    expect(code).toBe(4);
    expect(written).toContain("couldn't be made small enough");
    expect((await huge.computer.run("foyer line add --picture pie.jpg")).written).toContain(
      "pie.jpg couldn't be read: no such file",
    );
    expect(huge.sent).toEqual([]);

    const full = { code: "resource_exhausted", message: "There's no room." };
    const refused = computerWithPicture(
      async (given) => given,
      () => Response.json(full, { status: 429 }),
    );
    const told = await refused.computer.run("foyer line add --picture cake.jpg");
    expect(told.code).toBe(4);
    expect(told.written).toBe("foyer: There's no room.\nRun next: foyer household usage\n");
    expect(refused.sent).toHaveLength(1);
  });

  it("uploads the same picture again when the connection drops", async () => {
    let dropped = false;
    const { computer, sent } = computerWithPicture(
      async (given) => given,
      () => {
        if (dropped) return null;
        dropped = true;
        throw new Error("dropped");
      },
    );
    expect((await computer.run("foyer line add --picture cake.jpg")).code).toBe(0);
    expect(sent.map(({ method }) => method.split("/")[1])).toEqual([
      "UploadPicture",
      "UploadPicture",
      "AddPicture",
    ]);
    expect(sent[1]?.body).toEqual(sent[0]?.body);
  });
});

describe("who sees what was added or moved", () => {
  it.each([
    ["foyer item add Milk", { item: { id: "1", title: "Milk" } }, false],
    ["foyer item add Milk --in Home", { item: { id: "1", title: "Milk", shared: true } }, true],
    ["foyer item move 1 --in Home", { items: [{ id: "1", title: "Milk", shared: true }] }, true],
    ["foyer line add Milk", { rows: [{ line: { id: "1", text: "Milk" } }] }, false],
    ["foyer line move 1 --in Home", { rows: [], shared: true }, true],
    ["foyer space add Garden", { space: { id: "1", title: "Garden" } }, false],
    ["foyer space restore Home", { space: { id: "1", title: "Home", shared: true } }, true],
  ])("is said after %s", async (line, answer, isShared) => {
    const { computer } = computerAnsweredInTurn({ action, ...answer });
    const { printed } = await computer.run(line);
    expect(printed).toContain(
      isShared ? "Seen by everyone in the household." : "Seen only by you.",
    );
  });
});

describe("foyer history undo", () => {
  const actions = [{ ...action, id: "a3", undone: true }, { ...action, id: "a2" }, action];

  it("takes back the last action that isn't undone, or the one named", async () => {
    const { computer, asked } = computerAnsweredInTurn({ actions }, connectionDrops, { action });
    expect((await computer.run("foyer history undo")).printed).toBe("Undone: Ticked “Milk”.\n");
    await computer.run("foyer history undo a1");
    expect(asked).toEqual([
      { method: "HistoryService/List", request: { limit: 0 } },
      { method: "HistoryService/Undo", request: { actionId: "a2" } },
      { method: "HistoryService/Undo", request: { actionId: "a2" } },
      { method: "HistoryService/Undo", request: { actionId: "a1" } },
    ]);
  });

  it.each([
    [{}, "There's nothing to undo", "foyer history list"],
    [
      { actions: [actions[0]], more: true },
      "Name an earlier one",
      "foyer history list --limit 500",
    ],
  ])("says when there's none left: %j", async (answer, why, next) => {
    const { computer, asked } = computerAnsweredInTurn(answer);
    const { code, written } = await computer.run("foyer history undo");
    expect(code).toBe(4);
    expect(written).toContain(why);
    expect(written).toContain(`Run next: ${next}\n`);
    expect(asked).toHaveLength(1);
  });

  it("lists nothing for a connection that did nothing", async () => {
    const { computer } = computerAnsweredInTurn({});
    expect((await computer.run("foyer history list")).printed).toBe(
      "This connection did nothing in the last 30 days.\n",
    );
  });
});
