import { describe, expect, it, vi } from "vitest";
import {
  AppHistories,
  type AppHistoryCalls,
  byDay,
  canUndo,
  type Did,
  type ShownDid,
  type Stays,
  underDid,
} from "../src/settings/app-history";

const now = new Date(2026, 11, 22, 12).getTime();
const hour = 60 * 60_000;

function did(id: string, hoursAgo = 0, undone = false): Did {
  return { id, at: now - hoursAgo * hour, what: `Ticked “${id}”`, undone };
}

const shown = (each: Did, changed: Partial<ShownDid> = {}): ShownDid => {
  return { ...each, undoing: false, stays: null, ...changed };
};

const fails = async () => {
  throw new Error("Offline");
};

function historiesWith(calls: Partial<AppHistoryCalls> = {}) {
  const list = async () => [did("milk"), did("bread", 1)];
  return new AppHistories({ list, undo: async () => null, ...calls });
}

describe("what an app did", () => {
  it("is read, and stays as it was when that fails", async () => {
    const list = vi.fn(async () => [did("milk")]);
    list.mockRejectedValueOnce(new Error("Offline"));
    const histories = historiesWith({ list });
    const known = histories.of("laptop");
    expect(known.get()).toEqual({ did: null, failed: false });

    await histories.read("laptop");
    expect(known.get()).toEqual({ did: null, failed: true });
    await histories.read("laptop");
    expect(known.get()).toEqual({ did: [shown(did("milk"))], failed: false });
    list.mockRejectedValueOnce(new Error("Offline"));
    await histories.read("laptop");
    expect(known.get()).toEqual({ did: [shown(did("milk"))], failed: true });
    expect(histories.of("phone").get().did).toBeNull();
  });

  it("is undone one thing at a time, once the household says so", async () => {
    let answer = (_: Stays | null) => {};
    const undo = vi.fn(() => new Promise<Stays | null>((resolve) => (answer = resolve)));
    const histories = historiesWith({ undo });
    await histories.read("laptop");
    const [milk, bread] = [shown(did("milk")), shown(did("bread", 1))];

    const undoing = histories.undo("laptop", "milk");
    expect(histories.of("laptop").get().did).toEqual([{ ...milk, undoing: true }, bread]);
    answer(null);
    expect(await undoing).toBe(true);
    expect(histories.of("laptop").get().did).toEqual([{ ...milk, undone: true }, bread]);
    expect(undo).toHaveBeenCalledExactlyOnceWith("laptop", "milk");
  });

  it("stays, with why, when the household can't undo it", async () => {
    const undo = async (_: string, id: string) => {
      return id === "milk" ? null : { words: "It has a later action", onlyForNow: id === "bread" };
    };
    const list = async () => [did("milk"), did("bread"), did("eggs")];
    const histories = historiesWith({ undo, list });
    await histories.read("laptop");
    const stays = () =>
      histories
        .of("laptop")
        .get()
        .did?.map((each) => each.stays?.words ?? null);

    await histories.undo("laptop", "bread");
    await histories.undo("laptop", "eggs");
    expect(stays()).toEqual([null, "It has a later action", "It has a later action"]);
    expect(histories.of("laptop").get().did?.map(canUndo)).toEqual([true, true, false]);

    await histories.undo("laptop", "milk");
    expect(stays()).toEqual([null, null, "It has a later action"]);
  });

  it("has what it did since when it's read again, and keeps what was undone meanwhile", async () => {
    let answer = (_: Did[]) => {};
    const list = vi.fn(() => new Promise<Did[]>((resolve) => (answer = resolve)));
    list.mockResolvedValueOnce([did("milk")]);
    const histories = historiesWith({ list });
    await histories.read("laptop");

    const reading = histories.read("laptop");
    await histories.undo("laptop", "milk");
    answer([did("bread"), did("milk")]);
    await reading;
    expect(histories.of("laptop").get().did).toEqual([
      shown(did("bread")),
      shown(did("milk", 0, true)),
    ]);
  });

  it("says why something stays when it's read again, unless that was only for now", async () => {
    const undo = async (_: string, id: string) => ({ words: "Why", onlyForNow: id === "bread" });
    const histories = historiesWith({ undo });
    await histories.read("laptop");
    await histories.undo("laptop", "milk");
    await histories.undo("laptop", "bread");
    await histories.read("laptop");
    const known = histories.of("laptop").get().did;
    expect(known?.map(({ stays }) => stays?.words ?? null)).toEqual(["Why", null]);
    expect(known?.map(canUndo)).toEqual([false, true]);
  });

  it("is as it was when undoing it didn't work", async () => {
    const histories = historiesWith({ undo: fails });
    await histories.read("laptop");
    const before = histories.of("laptop").get();
    expect(await histories.undo("laptop", "milk")).toBe(false);
    expect(histories.of("laptop").get()).toEqual(before);
  });

  it("is forgotten once someone signs out, with whatever was still being read", async () => {
    const histories = historiesWith();
    await histories.read("laptop");
    const reading = histories.read("laptop");
    histories.signedOut();
    await reading;
    expect(histories.of("laptop").get()).toEqual({ did: null, failed: false });
  });
});

describe("how it's shown", () => {
  it("is by day, newest first", () => {
    const all = [did("a"), did("b", 2), did("c", 15), did("d", 48)].map((each) => shown(each));
    const days = byDay(all, now).map(({ name, did }) => [name, did.map(({ id }) => id)]);
    expect(days).toEqual([
      ["Today", ["a", "b"]],
      ["Yesterday", ["c"]],
      ["Sunday 20 December", ["d"]],
    ]);
  });

  it("says when under it, and why it stays", () => {
    expect(underDid(shown(did("a", 2.5)))).toBe("9:30");
    const stays = { words: "Ana has deleted it since, so it stays", onlyForNow: false };
    expect(underDid(shown(did("a"), { stays }))).toBe(
      "12:00. Ana has deleted it since, so it stays",
    );
    const refused = { words: "There's no such item or line", onlyForNow: false };
    expect(underDid(shown(did("a"), { stays: refused }))).toBe(
      "12:00. There’s no such item or line",
    );
  });

  it("offers Undo unless it's undone, being undone or has to stay", () => {
    expect(canUndo(shown(did("a")))).toBe(true);
    expect(canUndo(shown(did("a", 0, true)))).toBe(false);
    expect(canUndo(shown(did("a"), { undoing: true }))).toBe(false);
  });
});
