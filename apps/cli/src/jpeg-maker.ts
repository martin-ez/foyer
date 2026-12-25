import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Failure } from "./failure.ts";
import { orientationOf, sizeOf, withoutNotes } from "./jpeg-notes.ts";
import type { JpegMade } from "./surroundings.ts";

type Tool = (picture: Uint8Array, format: string, made: JpegMade) => Promise<Uint8Array | Missing>;

type Missing = typeof missing;

const missing = Symbol("A tool this computer doesn't have");

const tools: readonly Tool[] = [
  imageMagick("magick"),
  ...(process.platform === "win32" ? [] : [imageMagick("convert")]),
  sips,
];

/** Makes a picture an upright JPEG as `Surroundings.asJpeg` says, with a tool that this computer
 *  has: ImageMagick, or the one that comes with a Mac. */
export async function asJpeg(picture: Uint8Array, made: JpegMade): Promise<Uint8Array> {
  const format = formatOf(picture);
  if (!format) {
    throw refused(
      "It isn't a picture that Foyer takes, which is a JPEG, PNG, GIF, WebP, HEIC, AVIF, TIFF or BMP file.",
    );
  }
  let problem = "";
  for (const tool of tools) {
    try {
      const jpeg = await tool(picture, format, made);
      if (jpeg === missing) continue;
      if (sizeOf(jpeg)) return jpeg;
      problem ||= "nothing came out";
    } catch (error) {
      problem ||= error instanceof Error ? error.message : String(error);
    }
  }
  throw refused(
    problem
      ? `The picture couldn't be read: ${problem}`
      : "This computer has nothing to make a picture ready with. Install ImageMagick, from https://imagemagick.org, and try again.",
  );
}

function imageMagick(program: string): Tool {
  return async (picture, format, { longest, quality }) =>
    ran(
      program,
      [
        ...[`${format}:-[0]`, "-auto-orient"],
        ...["-background", "white", "-alpha", "remove", "-alpha", "off"],
        ...["-resize", `${longest}x${longest}>`, "-colorspace", "sRGB"],
        ...["+profile", "!icc,*", "+set", "comment"],
        ...["-quality", String(Math.round(quality * 100)), "jpeg:-"],
      ],
      picture,
    );
}

async function sips(
  picture: Uint8Array,
  format: string,
  { longest, quality }: JpegMade,
): Promise<Uint8Array | Missing> {
  const folder = await mkdtemp(path.join(tmpdir(), "foyer-picture-"));
  const file = path.join(folder, "picture.jpg");
  const asMade = (percent: number) => ["-s", "format", "jpeg", "-s", "formatOptions", `${percent}`];
  try {
    const given = path.join(folder, `given.${format}`);
    await writeFile(given, picture);
    if (ran("sips", [...asMade(100), given, "--out", file]) === missing) return missing;
    for (const turn of turnsUpright[orientationOf(await readFile(file))] ?? []) {
      ran("sips", [...turn, file]);
    }
    const { width = 0, height = 0 } = sizeOf(await readFile(file)) ?? {};
    const smaller = Math.max(width, height) > longest ? ["-Z", `${longest}`] : [];
    ran("sips", [...asMade(Math.round(quality * 100)), ...smaller, file, "--out", file]);
    return withoutNotes(await readFile(file));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const turnsUpright: Record<number, readonly (readonly string[])[]> = {
  2: [["-f", "horizontal"]],
  3: [["-r", "180"]],
  4: [["-f", "vertical"]],
  5: [
    ["-r", "90"],
    ["-f", "horizontal"],
  ],
  6: [["-r", "90"]],
  7: [
    ["-r", "270"],
    ["-f", "horizontal"],
  ],
  8: [["-r", "270"]],
};

function ran(program: string, given: readonly string[], input?: Uint8Array): Uint8Array | Missing {
  const { error, status, stdout, stderr } = spawnSync(program, given, {
    ...(input ? { input } : {}),
    maxBuffer: 256 * 1024 * 1024,
    timeout: 60_000,
  });
  if (error && "code" in error && error.code === "ENOENT") return missing;
  if (error) throw error;
  if (status === 0) return stdout;
  const [why = ""] = stderr.toString().trim().split("\n");
  throw new Error(why || `${program} failed`);
}

function formatOf(picture: Uint8Array): string | null {
  const start = Buffer.from(picture.subarray(0, 12)).toString("latin1");
  const kind = start.slice(8, 12);
  if (start.startsWith("\xff\xd8\xff")) return "jpeg";
  if (start.startsWith("\x89PNG")) return "png";
  if (start.startsWith("GIF8")) return "gif";
  if (start.startsWith("RIFF") && kind === "WEBP") return "webp";
  if (start.slice(4, 8) === "ftyp") return kind.startsWith("avi") ? "avif" : "heic";
  if (start.startsWith("II*\0") || start.startsWith("MM\0*")) return "tiff";
  return start.startsWith("BM") ? "bmp" : null;
}

function refused(message: string): Failure {
  return new Failure("refused", message, "foyer line add --help");
}
