import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  UploadRequestSchema,
  UploadResponseSchema,
} from "@foyer/shared/gen/foyer/image/v1/image_pb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPictureFile } from "../src/sync/fetch-picture-file";
import { uploadPicture } from "../src/sync/upload-picture";

const household = vi.hoisted(() => ({
  answer: (): Response => new Response(null, { status: 500 }),
  asked: [] as { url: string; headers: Headers; body: Uint8Array | null }[],
}));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

vi.mock("expo-secure-store", () => ({
  getItemAsync: async () => "the-session",
}));

vi.mock("expo/fetch", () => ({
  fetch: async (url: string, init: RequestInit = {}) => {
    const body = init.body ? new Uint8Array(await new Response(init.body).arrayBuffer()) : null;
    household.asked.push({ url, headers: new Headers(init.headers), body });
    return household.answer();
  },
}));

const imageId = "019a8f4e-5c00-7000-8000-0000000000a1";
const pageId = "019a8f4e-5c00-7000-8000-0000000000b1";
const picture = new Uint8Array([0xff, 0xd8, 1, 2, 3]);
const thumbnail = new Uint8Array([0xff, 0xd8, 4]);
const held = { imageId, pageId, picture, thumbnail, width: 1920, height: 1440 };

function refusal(status: number, code: string, message: string): Response {
  return Response.json({ code, message }, { status });
}

beforeEach(() => {
  household.asked = [];
});

describe("fetching a picture's file on the iPad", () => {
  it("asks the household's address for it with the iPad's session, and reads its bytes", async () => {
    household.answer = () => new Response(picture, { status: 200 });

    expect(await fetchPictureFile(imageId, "thumbnail")).toEqual(picture);
    expect(household.asked[0]?.url).toBe(`http://localhost:8787/images/${imageId}/thumbnail`);
    expect(household.asked[0]?.headers.get("Authorization")).toBe("Bearer the-session");
  });

  it("finds nothing for a picture the household doesn't show the member", async () => {
    household.answer = () => new Response(null, { status: 404 });

    expect(await fetchPictureFile(imageId, "picture")).toBeNull();
  });

  it("fails when the household can't answer, to try again", async () => {
    household.answer = () => new Response(null, { status: 503 });

    await expect(fetchPictureFile(imageId, "picture")).rejects.toThrow(/503/);
  });
});

describe("uploading a picture from the iPad", () => {
  it("sends both files for their page, with the iPad's session", async () => {
    household.answer = () =>
      new Response(toBinary(UploadResponseSchema, create(UploadResponseSchema)), {
        headers: { "Content-Type": "application/proto" },
      });

    expect(await uploadPicture(held)).toBe("sent");
    const [asked] = household.asked;
    expect(asked?.url).toBe("http://localhost:8787/foyer.image.v1.ImageService/Upload");
    expect(asked?.headers.get("Authorization")).toBe("Bearer the-session");
    expect(fromBinary(UploadRequestSchema, asked?.body ?? new Uint8Array())).toMatchObject({
      imageId,
      pageId,
      picture,
      thumbnail,
    });
  });

  it("is refused, with the household's reason, for files it won't keep or no room left", async () => {
    household.answer = () => refusal(400, "invalid_argument", "The picture is too large.");
    expect(await uploadPicture(held)).toEqual({
      refused: "The picture is too large.",
    });

    household.answer = () => refusal(429, "resource_exhausted", "Pictures are full.");
    expect(await uploadPicture(held)).toEqual({
      refused: "Pictures are full.",
    });
  });

  it("isn't sent when the household can't be reached or can't answer, to try again", async () => {
    household.answer = () => refusal(503, "unavailable", "Try later.");
    expect(await uploadPicture(held)).toBe("not-sent");

    household.answer = () => {
      throw new TypeError("Network request failed");
    };
    expect(await uploadPicture(held)).toBe("not-sent");
  });
});
