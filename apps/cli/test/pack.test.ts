import { execFile, execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { fromBinary } from "@bufbuild/protobuf";
import { UploadPictureRequestSchema } from "@foyer/shared/gen/foyer/api/v1/line_pb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tarEnd, tarEntry } from "../src/tar.ts";

const packer = fileURLToPath(new URL("../scripts/pack.mjs", import.meta.url));

let folder: string;
let household: Server;
let address: string;
let asked: { url: string | undefined; authorization: string | undefined; body: Buffer }[];

beforeAll(async () => {
  asked = [];
  household = createServer(async (request, response) => {
    const { url, headers } = request;
    asked.push({ url, authorization: headers.authorization, body: await buffer(request) });
    response.setHeader("Content-Type", headers["content-type"] ?? "");
    response.end(answers[url?.split("/").pop() ?? ""] ?? "{}");
  });
  await new Promise<void>((resolve) => household.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(household.address() as AddressInfo).port}`;

  folder = mkdtempSync(path.join(tmpdir(), "foyer-installed-"));
  execFileSync(process.execPath, [packer, folder]);
  const about = Buffer.from(JSON.stringify({ address }));
  const whole = Buffer.concat([
    readFileSync(path.join(folder, "cli", "package.tar")),
    tarEntry("package/household.json", about),
    tarEnd,
  ]);
  writeFileSync(path.join(folder, "cli.tgz"), gzipSync(whole));
  execFileSync("npm", ["install", "-g", "--offline", "--no-audit", "./cli.tgz"], {
    cwd: folder,
    env: {
      ...process.env,
      npm_config_prefix: path.join(folder, "installed"),
      npm_config_cache: path.join(folder, "cache"),
    },
    stdio: "ignore",
  });
}, 60_000);

afterAll(() => {
  household.close();
  rmSync(folder, { recursive: true, force: true });
});

const answers: Record<string, string> = {
  StartLogin: JSON.stringify({
    key: "foyer_a-key",
    code: "KTRW-PLXN",
    address: "https://foyer.example/connect",
    expiresAt: "2100-01-01T00:00:00Z",
    secondsBetweenTries: 0.01,
  }),
  FinishLogin: '{"state":"LOGIN_STATE_CONNECTED","member":{"id":"1","name":"Sam"}}',
  GetPicture: JSON.stringify({ line: { id: "1" }, jpeg: btoa("jpeg") }),
  UploadPicture: "",
  AddPicture: JSON.stringify({
    action: { id: "a1", what: "Added a picture to Home" },
    line: { id: "l1", kind: "LINE_KIND_PICTURE", picture: { width: 40, height: 30 } },
  }),
  GetStatus:
    '{"member":{"name":"Sam"},"timeZone":"Europe/Madrid","connectedAt":"2026-12-02T09:30:00Z"}',
};

type Ran = { code: number; printed: string; noted: string };

function foyer(typed: string[], environment: Record<string, string> = {}): Promise<Ran> {
  const env = {
    PATH: process.env.PATH,
    XDG_CONFIG_HOME: path.join(folder, "kept"),
    ...environment,
  };
  const command = path.join(folder, "installed", "bin", "foyer");
  return new Promise((resolve) => {
    const running = execFile(command, typed, { env }, (_, printed, noted) =>
      resolve({ code: running.exitCode ?? -1, printed, noted }),
    );
  });
}

describe("packing into a folder that has the command already", () => {
  const longAgo = new Date("2026-01-01T00:00:00Z");

  function packedOver(change: (tar: Buffer) => Buffer) {
    const tar = path.join(folder, "cli", "package.tar");
    const whole = readFileSync(tar);
    writeFileSync(tar, change(whole));
    utimesSync(tar, longAgo, longAgo);
    execFileSync(process.execPath, [packer, folder]);
    return { isWhole: readFileSync(tar).equals(whole), writtenAt: statSync(tar).mtime };
  }

  it("leaves it untouched when it's the same", () => {
    expect(packedOver((tar) => tar)).toEqual({ isWhole: true, writtenAt: longAgo });
  });

  it("replaces another version", () => {
    const { isWhole, writtenAt } = packedOver((tar) => tar.subarray(512));
    expect(isWhole).toBe(true);
    expect(writtenAt).not.toEqual(longAgo);
  });
});

describe("the command that npm installs", () => {
  it("shows its help", async () => {
    const { code, printed, noted } = await foyer([]);
    expect({ code, noted }).toEqual({ code: 0, noted: "" });
    expect(printed).toMatch(/^Foyer is /);
  });

  it("connects to the Foyer it was installed from, and keeps its key for whoever installed it", async () => {
    const { code, printed, noted } = await foyer(["auth", "login"]);

    expect({ code, printed }).toEqual({
      code: 0,
      printed: "Connected as Sam. It can do everything Sam can.\n",
    });
    expect(noted).toContain("KTRW-PLXN");
    const kept = path.join(folder, "kept", "foyer", "connection.json");
    expect(JSON.parse(readFileSync(kept, "utf8"))).toEqual({ address, key: "foyer_a-key" });
    expect(statSync(kept).mode & 0o777).toBe(0o600);

    expect((await foyer(["auth", "status"])).code).toBe(0);
    expect(asked.at(-1)).toMatchObject({
      url: "/foyer.api.v1.AuthService/GetStatus",
      authorization: "Bearer foyer_a-key",
    });
  });

  it("uses the key in FOYER_KEY before the one it keeps", async () => {
    expect((await foyer(["auth", "status"], { FOYER_KEY: "foyer_another" })).code).toBe(0);
    expect(asked.at(-1)?.authorization).toBe("Bearer foyer_another");
  });

  it("saves a picture as a file, and never over one", async () => {
    const file = path.join(folder, "picture.jpg");
    const download = () => foyer(["line", "download", "1", "--to", file]);

    expect((await download()).code).toBe(0);
    expect(readFileSync(file, "utf8")).toBe("jpeg");
    expect((await download()).code).toBe(4);
  });

  describe("adding a picture", () => {
    const start = [0xff, 0xd8];
    const segment = (marker: number, bytes: number[]) => {
      return [0xff, marker, 0, bytes.length + 2, ...bytes];
    };
    const inBytes = (text: string) => [...Buffer.from(text, "latin1")];
    const turnedOnItsSide = segment(
      0xe1,
      inBytes(`Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0`),
    );
    const whatColoursMean = segment(0xe2, inBytes("ICC_PROFILE\0sRGB"));
    const comment = segment(0xfe, inBytes("Taken at home"));
    const frame = segment(0xc0, [8, 0, 30, 0, 40, 0]);
    const scan = [0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9];
    const upright = Buffer.from([...start, ...whatColoursMean, ...frame, ...scan]);
    const fromCamera = Buffer.from([
      ...start,
      ...turnedOnItsSide,
      ...whatColoursMean,
      ...comment,
      ...frame,
      ...scan,
    ]);

    function computerWith(tools: Record<string, string>): string {
      const bin = mkdtempSync(path.join(folder, "bin-"));
      symlinkSync(process.execPath, path.join(bin, "node"));
      for (const [name, code] of Object.entries(tools)) {
        const program = `#!${process.execPath}\nconst fs = require("node:fs");\n${code}`;
        writeFileSync(path.join(bin, name), program, { mode: 0o755 });
      }
      return bin;
    }

    async function add(bin: string, picture: Uint8Array) {
      asked.length = 0;
      const file = path.join(bin, "picture.jpg");
      writeFileSync(file, picture);
      const ran = await foyer(["line", "add", "--picture", file], { PATH: bin });
      const uploaded = asked.find(({ url }) => url?.endsWith("/UploadPicture"));
      return {
        ...ran,
        uploaded: uploaded && fromBinary(UploadPictureRequestSchema, uploaded.body),
      };
    }

    it("makes it ready with ImageMagick", async () => {
      const magick = `
        const given = process.argv.slice(2);
        const size = given[given.indexOf("-resize") + 1].split("x")[0];
        fs.writeSync(1, Buffer.concat([fs.readFileSync(0), Buffer.from(size)]));`;
      const { code, printed, uploaded } = await add(computerWith({ magick }), upright);

      expect(code).toBe(0);
      expect(printed).toContain("Added a picture to Home.");
      const picture = Buffer.concat([upright, Buffer.from("1920")]);
      expect(Buffer.from(uploaded?.picture ?? [])).toEqual(picture);
      const thumbnail = Buffer.concat([picture, Buffer.from("512")]);
      expect(Buffer.from(uploaded?.thumbnail ?? [])).toEqual(thumbnail);
    });

    it("makes it ready with a Mac's own tool, upright and without what the camera noted", async () => {
      const bin = computerWith({
        sips: `
          const given = process.argv.slice(2);
          fs.appendFileSync(__dirname + "/done", given.join(" ") + "\\n");
          const from = given.find((each, at) => /^\\//.test(each) && given[at - 1] !== "--out");
          const to = given.includes("--out") ? given[given.indexOf("--out") + 1] : from;
          fs.writeFileSync(to, fs.readFileSync(from));`,
      });
      const { code, uploaded } = await add(bin, fromCamera);

      expect(code).toBe(0);
      expect(Buffer.from(uploaded?.picture ?? [])).toEqual(upright);
      expect(readFileSync(path.join(bin, "done"), "utf8")).toMatch(/^-r 90 /m);
    });

    it("says what to install without either, and what isn't a picture", async () => {
      const without = await add(computerWith({}), upright);
      expect(without).toMatchObject({ code: 4, uploaded: undefined });
      expect(without.noted).toContain("Install ImageMagick");
      const text = await add(computerWith({}), Buffer.from("Not a picture"));
      expect(text).toMatchObject({ code: 4, uploaded: undefined });
      expect(text.noted).toContain("isn't a picture that Foyer takes");
      const cannot = `process.stderr.write("no decoder\\n"); process.exitCode = 1;`;
      const failed = await add(computerWith({ magick: cannot }), upright);
      expect(failed).toMatchObject({ code: 4, uploaded: undefined });
      expect(failed.noted).toContain("The picture couldn't be read: no decoder");
    });
  });

  it("goes to the Foyer in FOYER_ADDRESS, and fails when nothing answers there", async () => {
    const nowhere = "http://127.0.0.1:9";
    const { code, printed, noted } = await foyer(["auth", "status"], { FOYER_ADDRESS: nowhere });
    expect({ code, printed }).toEqual({ code: 6, printed: "" });
    expect(noted).toContain(`Foyer can't be reached at ${nowhere}.`);
  });
});
