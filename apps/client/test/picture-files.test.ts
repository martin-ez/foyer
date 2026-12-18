import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dayPageId, type ImageFileKind } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HouseholdDatabase } from "../src/sync/household-database";
import { PictureFiles } from "../src/sync/picture-files";
import { openNodeSqlite } from "./node-sqlite";

const page = "item:019a8f4e-5c00-7000-8000-0000000000c1";
const otherPage = dayPageId("2026-11-25");
const beans = "019a8f4e-5c00-7000-8000-0000000000e1";
const roses = "019a8f4e-5c00-7000-8000-0000000000e2";

function fileOf(imageId: string, kind: ImageFileKind): Uint8Array {
  return new TextEncoder().encode(`${imageId} ${kind}`);
}

let folder: string;
let database: HouseholdDatabase;
let fetched: string[];
let reachable: boolean;
let files: PictureFiles;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "foyer-pictures-"));
  database = new HouseholdDatabase(Promise.resolve(openNodeSqlite(join(folder, "h.db"))), () =>
    Promise.resolve(),
  );
  fetched = [];
  reachable = true;
  files = new PictureFiles(database, async (imageId, kind) => {
    if (!reachable) throw new Error("Offline");
    fetched.push(`${imageId} ${kind}`);
    return imageId === roses ? null : fileOf(imageId, kind);
  });
});

afterEach(async () => {
  await database.forget();
  rmSync(folder, { recursive: true, force: true });
});

describe("the pictures' files the iPad keeps", () => {
  it("fetches both files of each picture on the pages it keeps while connected, once", async () => {
    files.keepOnly(new Map([[beans, page]]), true);
    await files.settled();
    files.keepOnly(new Map([[beans, page]]), true);
    await files.settled();

    expect(fetched).toEqual([`${beans} thumbnail`, `${beans} picture`]);
    expect(await database.pictureFile(beans, "thumbnail")).toEqual(fileOf(beans, "thumbnail"));
    expect(await database.pictureFile(beans, "picture")).toEqual(fileOf(beans, "picture"));
  });

  it("fetches nothing while offline, and what it lacks once connected", async () => {
    files.keepOnly(new Map([[beans, page]]), false);
    await files.settled();
    expect(fetched).toEqual([]);

    reachable = false;
    files.keepOnly(new Map([[beans, page]]), true);
    await files.settled();
    expect(await database.keptPictureFiles()).toEqual(new Map());

    reachable = true;
    files.keepOnly(new Map([[beans, page]]), true);
    await files.settled();
    expect(fetched).toEqual([`${beans} thumbnail`, `${beans} picture`]);
  });

  it("forgets the files of pictures no kept page shows any more", async () => {
    files.keepOnly(new Map([[beans, page]]), true);
    await files.settled();

    files.keepOnly(new Map(), false);
    await files.settled();

    expect(await database.keptPictureFiles()).toEqual(new Map());
  });

  it("fetches a file again after its page's files were forgotten, while the page is kept", async () => {
    files.keepOnly(new Map([[beans, otherPage]]), true);
    await files.settled();

    database.forgetPages([otherPage]);

    expect(await files.read(beans, "picture")).toEqual(fileOf(beans, "picture"));
    expect(await database.keptPictureFiles()).toEqual(new Map([[beans, new Set(["picture"])]]));
  });

  it("reads a file from what it keeps, or else from the household, or else not at all", async () => {
    files.keepOnly(new Map([[beans, page]]), true);
    await files.settled();
    fetched = [];

    expect(await files.read(beans, "thumbnail")).toEqual(fileOf(beans, "thumbnail"));
    expect(fetched).toEqual([]);
    expect(await files.read(roses, "thumbnail")).toBeNull();

    reachable = false;
    expect(await files.read("019a8f4e-5c00-7000-8000-0000000000e3", "picture")).toBeNull();
  });

  it("keeps a file it read from the household only for a page it keeps", async () => {
    const other = "019a8f4e-5c00-7000-8000-0000000000e3";

    await files.read(other, "thumbnail");

    expect(await database.keptPictureFiles()).toEqual(new Map());
  });
});
