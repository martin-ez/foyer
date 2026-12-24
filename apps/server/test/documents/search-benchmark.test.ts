import { reset } from "cloudflare:test";
import { benchmark, type Item, outcomesOf, reportOf } from "@foyer/search-benchmark";
import { newId, textOf } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { indexing } from "../../src/documents/search/indexing";
import { mostResults } from "../../src/documents/search/searching";
import { fakeModels } from "../../src/fake-models";
import { answerAsRecorded } from "../recorded-models";
import {
  type ChangeInit,
  change,
  type Device,
  itemCreate,
  join,
  lineCreate,
  makeSpace,
  theStore,
} from "./device";
import { passTime, work } from "./google";

const files = import.meta.glob<string>(
  "../../../../packages/search-benchmark/data/{pictures,thumbnails}/*.jpg",
  { query: "?inline", import: "default", eager: true },
);

const newestFirst = benchmark.items.map(({ id }) => id);
const uuids = new Map(newestFirst.toReversed().map((id) => [id, newId()]));
const idOf = new Map([...uuids].map(([id, uuid]) => [uuid, id]));

const answers = new Map<string, string[]>();

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2054, 11, 22, 9) });
  const recorder = inject("searchRecorder");
  vi.spyOn(fakeModels, "run").mockImplementation((model, input) =>
    answerAsRecorded(model, input, recorder),
  );
  const member = await join("Nora");
  await fill(member);
  passTime(indexing.settlesIn);
  await work();
  for (const { typed } of benchmark.searches) answers.set(typed, await search(member, typed));
}, 600_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

async function search({ memberId }: Device, typed: string): Promise<string[]> {
  const asked = { typed, limit: mostResults, withWords: true };
  const found = await theStore().search(memberId, asked);
  return found.map(({ itemId }) => idOf.get(itemId) ?? itemId);
}

async function fill(member: Device): Promise<void> {
  const spaces = new Map([["Inbox", member.space(SpaceKind.INBOX)]]);
  for (const { space } of benchmark.items) {
    if (!spaces.has(space)) spaces.set(space, await makeSpace(member, space));
  }
  const changes = benchmark.items.flatMap((item) => changesFor(item, spaces.get(item.space) ?? ""));
  expect((await member.make(...changes)).filter((refused) => refused !== null)).toEqual([]);
  for (const { file, on } of benchmark.pictures) {
    const [lineId, pictureId] = [newId(), newId()];
    const picture = { pictureId, width: 1024, height: 1024 };
    const line = { kind: LineKind.PICTURE, picture };
    expect(await member.make(lineCreate(lineId, uuidOf(on), "", line))).toEqual([null]);
    await theStore().keepPicture(member.memberId, {
      pictureId,
      picture: jpegFrom("pictures", file),
      thumbnail: jpegFrom("thumbnails", file),
    });
  }
}

function changesFor({ id, title, task, done, lines = [], ...item }: Item, spaceId: string) {
  const itemId = uuidOf(id);
  const changes: ChangeInit[] = [
    itemCreate(itemId, item.in ? uuidOf(item.in) : spaceId, { title, task }),
    ...lines.map((line) =>
      line.startsWith("# ")
        ? lineCreate(newId(), itemId, textOf(line.slice(2)), { kind: LineKind.HEADING })
        : lineCreate(newId(), itemId, textOf(line)),
    ),
  ];
  if (done) changes.push(change("itemTick", { tickId: newId(), itemId, today: "2054-12-22" }));
  return changes;
}

function uuidOf(id: string): string {
  return uuids.get(id) ?? "";
}

function jpegFrom(folder: "pictures" | "thumbnails", file: string): Uint8Array {
  const url = files[`../../../../packages/search-benchmark/data/${folder}/${file}`] ?? "";
  return Uint8Array.from(atob(url.split(",")[1] ?? ""), (letter) => letter.charCodeAt(0));
}

describe("the search on the made-up household", () => {
  it.each(["choosing", "reporting"] as const)("finds as much as before, %s", async (half) => {
    const report = reportOf(outcomesOf(benchmark, half, (typed) => answers.get(typed) ?? []));

    await expect(report).toMatchFileSnapshot(`./search-benchmark/search-${half}.md`);
  });
});
