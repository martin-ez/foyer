import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";
import type { ImageFileKind } from "@foyer/shared";
import type { ImageService } from "@foyer/shared/gen/foyer/image/v1/image_pb";
import { sessionCookie } from "./cookies";
import { householdOf } from "./households";
import { householdOfCall, sessionTokenIn, signedInMember } from "./signed-in";

const full =
  "Pictures already take all the room the household keeps for them. Peel some off to make room.";

/** Keeps the files of pictures that signed-in members stick on notes' pages. */
export const imageService: ServiceImpl<typeof ImageService> = {
  async upload({ imageId, pageId, picture, thumbnail }, context) {
    const member = await signedInMember(context);
    const uploaded = await householdOfCall(context).uploadImage(member.id, {
      imageId,
      pageId,
      picture,
      thumbnail,
    });
    if (uploaded === "full") throw new ConnectError(full, Code.ResourceExhausted);
    if (uploaded !== "uploaded") throw new ConnectError(uploaded.refused, Code.InvalidArgument);
    return {};
  },
};

/** How long browsers and devices keep a picture's file: for good, since it never changes. */
const keptForGood = "private, max-age=31536000, immutable";

/** Answers a request for one of a picture's files, with the session's cookie or bearer token, as
 *  a JPEG they keep for good. Answers 404 for an image that doesn't exist or whose page the member
 *  can't see, so nobody learns which ids exist. */
export async function serveImageFile(
  request: Request,
  file: { imageId: string; kind: ImageFileKind },
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  const household = householdOf(request.headers, url);
  const carried = sessionTokenIn(request.headers);
  const session = carried && (await household.sessionFor(carried.token));
  if (!carried || !session) return notThere(401);
  const bytes = await household.imageFile(session.member.id, file.imageId, file.kind);
  if (!bytes) return notThere(404);
  const headers = new Headers({
    "Content-Type": "image/jpeg",
    "Content-Length": String(bytes.length),
    "Cache-Control": keptForGood,
    "X-Content-Type-Options": "nosniff",
  });
  if (session.renewed && carried.inCookie) {
    headers.append("Set-Cookie", sessionCookie(carried.token, url));
  }
  return new Response(request.method === "HEAD" ? null : bytes, { headers });
}

function notThere(status: number): Response {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
