import { runInDurableObject } from "cloudflare:test";
import { a4Portrait, itemPageId, newId } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { expect } from "vitest";
import type { CheckName } from "../../src/conversion/check";
import type { ReportForMember } from "../../src/conversion/report";
import type { Step } from "../../src/conversion/run";
import { theHousehold } from "../../src/household";
import { backendUrl, imageClient, requestBackend, requestBackendWith } from "../backend";
import { Device as NewDevice, theStore } from "../documents/device";
import { jpegOf } from "../pictures";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  itemDelete,
  pageCreate,
  signIn,
  spaceCreate,
  stickerPlace,
  textBlockCreate,
  textGroupCreate,
} from "../sync-device";

const restoreToken = "restore-token";

/** A member of a made-up household, with a device running today's app. */
export type Person = { memberId: string; token: string; device: Device };

const people: Person[] = [];

/** Signs a member in and connects a device of theirs, running today's app. */
export async function moveIn(email: string): Promise<Person> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  await device.welcome();
  const person = { memberId, token, device };
  people.push(person);
  return person;
}

/** Closes the devices of everyone who moved in. */
export function moveOut(): void {
  for (const { device } of people.splice(0)) device.close();
}

/** Makes changes in today's app, none of which can be refused. */
export async function change(person: Person, ...changes: ChangeInit[]): Promise<void> {
  const { results } = await person.device.push(...changes);
  const refused = results.flatMap(({ result }) =>
    result.case === "refused" ? [result.value.reason] : [],
  );
  expect(refused).toEqual([]);
}

/** Makes something in today's app, and gives its id. */
export async function make(person: Person, made: ChangeInit): Promise<string> {
  await change(person, made);
  return idOf(made);
}

/** Makes a shared space in today's app. */
export function makeSpace(person: Person, name: string): Promise<string> {
  return make(person, spaceCreate({ name }));
}

/** The id of a member's Inbox, or of the Budget, in today's app. */
export async function spaceOfKind(person: Person, kind: number): Promise<string> {
  for (const { rows } of await person.device.catchUp()) {
    for (const { row } of rows) {
      if (row.case === "space" && row.value.kind === kind) return row.value.id;
    }
  }
  throw new Error("This device has no such space.");
}

/** Makes a note in today's app, with its first page. */
export async function makeNote(
  person: Person,
  spaceId: string,
  title: string,
  at?: number,
): Promise<{ noteId: string; pageId: string }> {
  const made = at === undefined ? {} : { at: { seconds: BigInt(at / 1000), nanos: 0 } };
  const noteId = await make(person, itemCreate({ kind: ItemKind.NOTE, spaceId, title }, made));
  const pageId = itemPageId(noteId);
  await change(
    person,
    pageCreate({ pageId, kind: PageKind.ITEM, itemId: noteId, ...a4Portrait, guides: "lines" }),
  );
  return { noteId, pageId };
}

/** Types lines on a page in today's app, in one piece of text, and gives their ids. */
export async function type(
  person: Person,
  pageId: string,
  place: { x: number; y: number },
  ...lines: string[]
): Promise<string[]> {
  const group = textGroupCreate({ pageId, ...place });
  const blocks = lines.map((markdown, index) =>
    textBlockCreate({ groupId: idOf(group), order: `${index}V`, markdown }),
  );
  await change(person, group, ...blocks);
  return blocks.map(idOf);
}

/** Leaves words on a calendar page, as today's app did before those pages stopped taking them. */
export async function typeOnCalendar(
  person: Person,
  pageId: string,
  spaceId: string,
  words: string,
): Promise<void> {
  const note = await makeNote(person, spaceId, "");
  await type(person, note.pageId, { x: 10, y: 10 }, words);
  await tamperWithTodays(
    "UPDATE text_groups SET page_id = ? WHERE page_id = ?",
    pageId,
    note.pageId,
  );
  await change(person, itemDelete(note.noteId));
}

/** Puts a picture on a note's page in today's app, and gives its sticker, its id and its files. */
export async function putPicture(
  person: Person,
  pageId: string,
  { caption = "", x = 36, y = 36 } = {},
) {
  const imageId = newId();
  const files = { picture: jpegOf(1920, 1440, 4000), thumbnail: jpegOf(512, 384, 400) };
  const headers = { Authorization: `Bearer ${person.token}` };
  await imageClient().upload({ imageId, pageId, ...files }, { headers });
  const stickerId = await make(
    person,
    stickerPlace({ pageId, itemId: "", imageId, caption, x, y, kind: StickerKind.IMAGE }),
  );
  return { stickerId, imageId, ...files };
}

/** Asks for the next step of a conversion, as the owner's script does, or starts one. */
export function askToConvert(
  body: { start?: string } | string,
  token = restoreToken,
): Promise<Response> {
  const settings: Partial<Cloudflare.Env> & { RESTORE_TOKEN: string } = {
    RESTORE_TOKEN: restoreToken,
  };
  return requestBackendWith(settings, `${backendUrl}/convert`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

type Doing = Extract<Step, { doing: unknown }>["doing"];

/** Converts the household from start to end, as the owner's script does, and gives the names of the
 *  checks that failed. `before` is called once, just before a step of each kind. */
export async function convert(
  options: { space?: string; before?: Partial<Record<Doing, () => Promise<unknown>>> } = {},
): Promise<CheckName[]> {
  const before = { ...options.before };
  let step = await stepFrom(await askToConvert({ start: options.space ?? "" }));
  while ("doing" in step) {
    const { doing } = step;
    await before[doing]?.();
    delete before[doing];
    step = await stepFrom(await askToConvert({}));
  }
  if ("problem" in step) throw new Error(step.problem);
  return step.checks.flatMap(({ name, passed }) => (passed ? [] : [name]));
}

async function stepFrom(response: Response): Promise<Step> {
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

/** A new device of a member's running the new app, which has downloaded everything they see. */
export async function openNewApp({ memberId }: Person): Promise<NewDevice> {
  const device = new NewDevice(memberId);
  await device.sync();
  return device;
}

/** The report a member can read. */
export async function reportFor({ memberId }: Person): Promise<ReportForMember> {
  const report = await theStore().conversionReport(memberId);
  if (!report) throw new Error("There's no report.");
  return report as ReportForMember;
}

/** The words of a kind of thing to look at in a member's report. */
export async function noticed(
  person: Person,
  kind: ReportForMember["notices"][number]["kind"],
): Promise<string[]> {
  const { notices } = await reportFor(person);
  return notices.filter((notice) => notice.kind === kind).map(({ words }) => words);
}

/** Opens an address of the backend in a member's browser. */
export function open({ token }: Person, path: string): Promise<Response> {
  return requestBackend(`${backendUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
}

/** Changes the new store behind the conversion's back, as a mistake in it would. */
export async function tamper(query: string, ...values: SqlStorageValue[]): Promise<void> {
  const changed = await runInDurableObject(theStore(), (_, { storage }) => {
    storage.sql.exec("PRAGMA defer_foreign_keys = ON");
    return storage.sql.exec(query, ...values).rowsWritten;
  });
  expect(changed).toBeGreaterThan(0);
}

/** Puts something in today's store that today's app made once, but doesn't any more. */
export async function tamperWithTodays(query: string, ...values: SqlStorageValue[]): Promise<void> {
  const changed = await runInDurableObject(
    theHousehold(),
    (_, { storage }) => storage.sql.exec(query, ...values).rowsWritten,
  );
  expect(changed).toBeGreaterThan(0);
}
