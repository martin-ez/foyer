import { describe, expect, it } from "vitest";
import { dataUriOf } from "../src/page/picture-bytes";

function bytesOf(uri: string): Uint8Array {
  const [kind, base64 = ""] = uri.split(",");
  expect(kind).toBe("data:image/jpeg;base64");
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

describe("dataUriOf", () => {
  it("gives a JPEG's bytes as an address that holds them", () => {
    const file = new Uint8Array([0xff, 0xd8, 0, 127, 128, 255, 0xff, 0xd9]);

    expect(bytesOf(dataUriOf(file))).toEqual(file);
  });

  it("holds every byte of a large picture", () => {
    const file = Uint8Array.from({ length: 100_000 }, (_, at) => (at * 31) % 256);

    expect(bytesOf(dataUriOf(file))).toEqual(file);
  });
});
