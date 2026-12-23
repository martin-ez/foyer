import { reset } from "cloudflare:test";
import { itemPageId } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reportPath } from "../../src/conversion/service";
import { backendUrl, requestBackend } from "../backend";
import { spaceCreate, strokeAdd } from "../sync-device";
import {
  askToConvert,
  change,
  convert,
  make,
  makeNote,
  makeSpace,
  moveIn,
  moveOut,
  open,
  type Person,
  reportFor,
  tamper,
  type,
} from "./home";

let alex: Person;
let sam: Person;

beforeEach(async () => {
  alex = await moveIn("member@example.com");
  sam = await moveIn("housemate@example.com");
});

afterEach(async () => {
  moveOut();
  await reset();
});

const ask = (init: RequestInit) => requestBackend(`${backendUrl}/convert`, init);

describe("asking for a conversion", () => {
  it("takes only a POST with the owner's secret, on a Worker that has one", async () => {
    expect((await ask({})).status).toBe(405);
    expect((await ask({ method: "POST", body: "{}" })).status).toBe(403);
    expect((await askToConvert({ start: "" }, "another-secret")).status).toBe(401);
  });

  it("refuses anything but JSON", async () => {
    const response = await askToConvert("not JSON");

    expect(response.status).toBe(400);
  });

  it("runs one at a time", async () => {
    const both = await Promise.all([askToConvert({ start: "" }), askToConvert({ start: "" })]);

    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it("goes on only with a conversion that was started", async () => {
    const response = await askToConvert({});

    expect(response.status).toBe(409);
    expect(await response.text()).toBe("No conversion was started.");
  });

  it("says again how the last one went, for a script that missed the answer", async () => {
    await convert();

    const step = await (await askToConvert({})).json<{ done: true; checks: unknown[] }>();

    expect(step.done).toBe(true);
    expect(step.checks).toHaveLength(8);
  });
});

describe("a conversion's report", () => {
  it("opens only for someone signed in", async () => {
    await convert();

    expect((await requestBackend(`${backendUrl}${reportPath}`)).status).toBe(401);
    expect((await open(alex, reportPath)).status).toBe(200);
    const posted = await requestBackend(`${backendUrl}${reportPath}`, { method: "POST" });
    expect(posted.status).toBe(405);
  });

  it("says so when nothing was converted yet", async () => {
    expect(await (await open(alex, reportPath)).text()).toContain("Nothing has been converted");
  });

  it("says which checks failed, about what, and what needs a look", async () => {
    const { pageId } = await makeNote(alex, await makeSpace(alex, "Garden"), "Shopping");
    const [seeds = ""] = await type(alex, pageId, { x: 36, y: 40 }, "- Seeds", "  - Basil");
    await convert({
      before: { checks: () => tamper("UPDATE lines SET text = 'Seed' WHERE id = ?", seeds) },
    });

    const page = await (await open(alex, reportPath)).text();

    expect(page).toContain("1 of 8 checks failed");
    expect(page).toContain("Seeds, in Garden");
    expect(page).toContain("Lists inside lists");
    expect(page).toContain("Shopping");
  });

  it("shows each drawing-only note's ink to whoever sees its space, whatever it's called", async () => {
    const name = `<b>"Attic" & more</b>`;
    const attic = await make(alex, spaceCreate({ name, kind: SpaceKind.PERSONAL }));
    const { noteId } = await makeNote(alex, attic, "");
    await change(alex, strokeAdd({ pageId: itemPageId(noteId), colour: 0x336699 }));
    await convert();
    const [drawing] = (await reportFor(alex)).notices;
    const path = `/conversion/drawings/${drawing?.id}.svg`;

    const page = await (await open(alex, reportPath)).text();
    expect(page).toContain(path);
    expect(page).toContain("&lt;b&gt;&quot;Attic&quot; &amp; more&lt;/b&gt;");
    expect(page).not.toContain(name);
    const picture = await open(alex, path);
    expect(picture.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(await picture.text()).toContain("#336699");
    expect((await open(sam, path)).status).toBe(404);
    expect(await (await open(sam, reportPath)).text()).not.toContain("Attic");
  });
});
