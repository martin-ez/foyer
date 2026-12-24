import { householdOf } from "./households";
import { refuseUnlessOwner } from "./owner";

/** Where the owner's script asks for a copy of the household now. */
export const copyPath = "/copy";

/** Answers the owner's script, which carries the `RESTORE_TOKEN` secret: starts a copy with `start`,
 *  and otherwise says what became of the last one it started. */
export async function handleCopy(request: Request): Promise<Response> {
  const refused = await refuseUnlessOwner(request);
  if (refused) return refused;
  let body: { start?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Send JSON.", { status: 400 });
  }
  const household = householdOf(request);
  const copy = await (body.start === true ? household.startCopy() : household.askedCopy());
  if ("problem" in copy) return new Response(copy.problem, { status: 409 });
  return Response.json(copy);
}
