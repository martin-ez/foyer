import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { a4Portrait, imageStickerSize, itemPageId, newId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import {
  type Change,
  type DeviceMessage,
  DeviceMessageSchema,
  HouseholdMessageSchema,
  type Push,
  RowKind,
  type RowSchema,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Connect,
  type ConnectionEvents,
  type HeldPicture,
  HouseholdSync,
  type KeptChange,
  type PickedPicture,
  type UnsentChanges,
  type UnsentPictures,
  type Uploaded,
} from "../src/sync/household-sync";

type RowInit = MessageInitShape<typeof RowSchema>;

const me = "019a8f4e-5c00-7000-8000-000000000001";
const housemate = "019a8f4e-5c00-7000-8000-000000000002";
const home = "019a8f4e-5c00-7000-8000-0000000000a2";
const noteId = "019a8f4e-5c00-7000-8000-0000000000c1";
const notePage = itemPageId(noteId);

class HouseholdEnd {
  readonly received: DeviceMessage[] = [];

  constructor(readonly events: ConnectionEvents) {}

  send(data: Uint8Array | string) {
    if (typeof data !== "string") this.received.push(fromBinary(DeviceMessageSchema, data));
  }

  close() {}

  welcome(seq: number) {
    this.#say({ case: "welcome", value: { seq: BigInt(seq), memberId: me, generation: "" } });
  }

  reply(rows: RowInit[], cursor: number) {
    this.#say({ case: "pullReply", value: { rows, cursor: BigInt(cursor), done: true } });
  }

  update(...rows: RowInit[]) {
    this.#say({ case: "updates", value: { rows } });
  }

  commit(push: Push, refused: Record<string, string> = {}) {
    const results = push.changes.map(({ changeId }, index) => ({
      changeId,
      result: refused[changeId]
        ? { case: "refused" as const, value: { reason: refused[changeId] } }
        : { case: "seq" as const, value: BigInt(100 + index) },
    }));
    this.#say({ case: "committed", value: { pushId: push.pushId, results } });
  }

  pushed(): Change[] {
    return this.received.flatMap(({ message }) =>
      message.case === "push" ? message.value.changes : [],
    );
  }

  pushes(): Push[] {
    return this.received.flatMap(({ message }) => (message.case === "push" ? [message.value] : []));
  }

  #say(message: MessageInitShape<typeof HouseholdMessageSchema>["message"]) {
    this.events.received(
      toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message })),
    );
  }
}

class KeptChanges implements UnsentChanges {
  kept: KeptChange[] = [];
  load = async () => [...this.kept];
  keep = (changes: KeptChange[]) => {
    this.kept.push(...changes);
  };
  forget = (changeIds: string[]) => {
    this.kept = this.kept.filter(({ changeId }) => !changeIds.includes(changeId));
  };
}

class KeptPictures implements UnsentPictures {
  kept = new Map<string, HeldPicture>();
  load = async () => [...this.kept.values()];
  keep = (picture: HeldPicture) => {
    this.kept.set(picture.imageId, picture);
  };
  forget = (imageIds: string[]) => {
    for (const imageId of imageIds) this.kept.delete(imageId);
  };
}

/** Uploads that wait until the test answers each. */
class Uploads {
  readonly asked: { picture: HeldPicture; answer: (uploaded: Uploaded) => void }[] = [];
  readonly upload = (picture: HeldPicture) =>
    new Promise<Uploaded>((answer) => this.asked.push({ picture, answer }));

  async answer(uploaded: Uploaded) {
    const asked = this.asked.shift();
    if (!asked) throw new Error("Nothing was uploaded");
    asked.answer(uploaded);
    await vi.advanceTimersByTimeAsync(0);
  }
}

const picked: PickedPicture = {
  picture: new Uint8Array([0xff, 0xd8, 1, 2, 3]),
  thumbnail: new Uint8Array([0xff, 0xd8, 4]),
  width: 1600,
  height: 1200,
};

let connections: HouseholdEnd[];
let unsent: KeptChanges;
let pictures: KeptPictures;
let uploads: Uploads;
let sync: HouseholdSync;

const connect: Connect = (events) => {
  const end = new HouseholdEnd(events);
  connections.push(end);
  return end;
};

function household(): HouseholdEnd {
  const end = connections.at(-1);
  if (!end) throw new Error("The device hasn't connected");
  return end;
}

const spaceRow: RowInit = {
  seq: 1n,
  row: { case: "space", value: { id: home, kind: SpaceKind.SHARED, name: "Home" } },
};
const noteRow: RowInit = {
  seq: 2n,
  row: {
    case: "item",
    value: { id: noteId, kind: ItemKind.NOTE, spaceId: home, title: "Garden plans" },
  },
};
const pageRow: RowInit = {
  seq: 3n,
  row: {
    case: "page",
    value: { id: notePage, kind: PageKind.ITEM, itemId: noteId, ...a4Portrait },
  },
};

function newSync() {
  return new HouseholdSync({
    memberId: me,
    connect,
    unsent,
    unsentPictures: pictures,
    upload: uploads.upload,
  });
}

async function startUpToDate(rows: RowInit[] = [spaceRow, noteRow, pageRow]) {
  sync.start();
  await vi.advanceTimersByTimeAsync(0);
  household().welcome(rows.length);
  household().reply(rows, rows.length);
}

function stickersOnNote() {
  return [...sync.getState().stickers.values()].filter(({ pageId }) => pageId === notePage);
}

function placed(change: Change) {
  return change.change.case === "stickerPlace" ? change.change.value : null;
}

beforeEach(() => {
  vi.useFakeTimers();
  connections = [];
  unsent = new KeptChanges();
  pictures = new KeptPictures();
  uploads = new Uploads();
  sync = newSync();
});

afterEach(() => {
  sync.stop();
  vi.useRealTimers();
});

describe("sticking a picture on a note's page", () => {
  it("shows it at once, waiting to be sent, with its caption and shape", async () => {
    await startUpToDate();

    const stickerId = sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "  Bean wigwam  ");

    const state = sync.getState();
    const [sticker] = stickersOnNote();
    expect(sticker).toMatchObject({
      id: stickerId,
      kind: StickerKind.IMAGE,
      itemId: "",
      caption: "Bean wigwam",
      imageWidth: 1600,
      imageHeight: 1200,
      x: 60,
      y: 200,
    });
    expect(state.picturesHere.get(sticker?.imageId ?? "")).toMatchObject({
      ...picked,
      pageId: notePage,
      waiting: true,
    });
    expect(state.unsaved).toBe(1);
  });

  it("keeps the picture on the page", async () => {
    await startUpToDate();

    sync.stickPicture(notePage, { x: 5000, y: -40 }, picked, "");

    const size = imageStickerSize({ width: 1600, height: 1200 }, true);
    expect(stickersOnNote()[0]).toMatchObject({ x: a4Portrait.width - size.width, y: 0 });
  });

  it("cuts its caption to 500 characters", async () => {
    await startUpToDate();

    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "a".repeat(600));

    expect(stickersOnNote()[0]?.caption).toBe("a".repeat(500));
  });

  it("sends its files first, then the sticker, and keeps them until the household has both", async () => {
    await startUpToDate();
    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "Bean wigwam");
    const [{ imageId }] = [...pictures.kept.values()] as [HeldPicture];

    expect(uploads.asked.map(({ picture }) => picture)).toEqual([
      { ...picked, imageId, pageId: notePage },
    ]);
    expect(household().pushed()).toEqual([]);

    await uploads.answer("sent");

    const [push] = household().pushes();
    expect(push?.changes.map(placed)).toMatchObject([
      { pageId: notePage, kind: StickerKind.IMAGE, imageId, caption: "Bean wigwam", itemId: "" },
    ]);
    expect(pictures.kept.has(imageId)).toBe(true);

    household().commit(push as Push);

    expect(pictures.kept.size).toBe(0);
    expect(unsent.kept).toEqual([]);
    expect(sync.getState().picturesHere.get(imageId)?.waiting).toBe(false);
  });

  it("sends nothing while offline, and sends the files once connected again", async () => {
    await startUpToDate();
    household().events.closed(1006);
    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");

    expect(uploads.asked).toEqual([]);

    await vi.advanceTimersByTimeAsync(1000);
    household().welcome(3);
    household().reply([], 3);

    expect(uploads.asked).toHaveLength(1);
  });

  it("makes the page first when nothing is on it yet, and sends the files once the household has it", async () => {
    await startUpToDate([spaceRow, noteRow]);

    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");

    const [creating] = household().pushes();
    expect(creating?.changes.map(({ change }) => change.case)).toEqual(["pageCreate"]);
    expect(uploads.asked).toEqual([]);

    household().commit(creating as Push);

    expect(uploads.asked).toHaveLength(1);
  });

  it("holds back moving and taking off the picture until it's sent, and sends them after it", async () => {
    await startUpToDate();
    const stickerId = sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");
    sync.moveSticker(stickerId, 80, 300);
    sync.takeOffPage(stickerId);

    expect(stickersOnNote()).toEqual([]);
    expect(household().pushed()).toEqual([]);

    await uploads.answer("sent");

    expect(
      household()
        .pushed()
        .map(({ change }) => change.case),
    ).toEqual(["stickerPlace", "stickerMove", "stickerRemove"]);
  });

  it("sends other changes while a picture waits", async () => {
    await startUpToDate();
    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");

    sync.setTitle(noteId, "Garden");

    expect(
      household()
        .pushed()
        .map(({ change }) => change.case),
    ).toEqual(["itemSetTitle"]);
  });

  it("tries sending the files again later when they couldn't be sent", async () => {
    await startUpToDate();
    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");

    await uploads.answer("not-sent");
    expect(uploads.asked).toEqual([]);

    await vi.advanceTimersByTimeAsync(1000);

    expect(uploads.asked).toHaveLength(1);
  });

  it("takes the picture off and says so when the household refuses its files", async () => {
    await startUpToDate();
    const stickerId = sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");
    sync.moveSticker(stickerId, 80, 300);

    await uploads.answer({ refused: "Pictures already take all the room." });

    const state = sync.getState();
    expect(stickersOnNote()).toEqual([]);
    expect(state.picturesHere.size).toBe(0);
    expect(state.problems).toEqual([
      "Couldn't save sticking a picture on a page: Pictures already take all the room.",
    ]);
    expect(state.unsaved).toBe(0);
    expect(unsent.kept).toEqual([]);
    expect(pictures.kept.size).toBe(0);
    expect(household().pushed()).toEqual([]);
  });

  it("forgets the files when the household refuses the sticker", async () => {
    await startUpToDate();
    sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "");
    await uploads.answer("sent");
    const [push] = household().pushes() as [Push];

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "The note is archived." });

    expect(stickersOnNote()).toEqual([]);
    expect(pictures.kept.size).toBe(0);
    expect(sync.getState().problems).toEqual([
      "Couldn't save sticking a picture on a page: The note is archived.",
    ]);
  });

  it("sends a picture stuck before the app was closed once it's opened again", async () => {
    await startUpToDate();
    household().events.closed(1006);
    const stickerId = sync.stickPicture(notePage, { x: 60, y: 200 }, picked, "Beans");
    sync.stop();

    sync = newSync();
    await startUpToDate();

    expect(stickersOnNote()).toMatchObject([
      { id: stickerId, caption: "Beans", imageWidth: 1600, imageHeight: 1200 },
    ]);
    expect([...sync.getState().picturesHere.values()]).toMatchObject([{ waiting: true }]);
    expect(uploads.asked).toHaveLength(1);
  });

  it("forgets files kept for a sticker the household already has", async () => {
    pictures.keep({ ...picked, imageId: newId(), pageId: notePage });

    await startUpToDate();

    expect(pictures.kept.size).toBe(0);
    expect(sync.getState().picturesHere.size).toBe(0);
  });
});

describe("a picture already on a page", () => {
  const imageId = "019a8f4e-5c00-7000-8000-0000000000e1";
  const stickerId = "019a8f4e-5c00-7000-8000-0000000000e2";
  const stickerRow: RowInit = {
    seq: 4n,
    row: {
      case: "sticker",
      value: {
        id: stickerId,
        pageId: notePage,
        kind: StickerKind.IMAGE,
        imageId,
        caption: "Beans",
        imageWidth: 900,
        imageHeight: 1200,
        x: 36,
        y: 140,
        placedBy: housemate,
      },
    },
  };

  it("is taken off as any sticker", async () => {
    await startUpToDate([spaceRow, noteRow, pageRow, stickerRow]);

    sync.takeOffPage(stickerId);

    expect(
      household()
        .pushed()
        .map(({ change }) => change.case),
    ).toEqual(["stickerRemove"]);
    expect(stickersOnNote()).toEqual([]);
  });

  it("goes back on as a new sticker with the same picture and caption, such as to undo", async () => {
    await startUpToDate([spaceRow, noteRow, pageRow, stickerRow]);
    sync.takeOffPage(stickerId);
    household().update({
      seq: 5n,
      row: { case: "deleted", value: { kind: RowKind.STICKER, id: stickerId } },
    });

    const again = sync.stickPictureAgain(
      notePage,
      { x: 36, y: 140 },
      { imageId, caption: "Beans" },
    );

    expect(again).not.toBe(stickerId);
    expect(stickersOnNote()).toMatchObject([
      { id: again, imageId, caption: "Beans", imageWidth: 900, imageHeight: 1200 },
    ]);
    expect(household().pushed().map(placed).at(-1)).toMatchObject({
      stickerId: again,
      imageId,
      caption: "Beans",
      kind: StickerKind.IMAGE,
    });
    expect(uploads.asked).toEqual([]);
  });
});
