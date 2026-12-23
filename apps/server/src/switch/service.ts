import { answerPage } from "../conversion/plain-page";
import { documentsOf } from "../documents/sync";
import { householdOf } from "../households";
import { refuseUnlessOwner } from "../restore";
import { sessionIn } from "../signed-in";
import { writtenSincePage } from "./written-since-page";

/** Where the owner's script asks for a step of the switch to the new app, or of the way back. */
export const switchPath = "/switch";

/** Where a member reads what was written in the new app since the switch. It ends as a file does,
 *  because the web app's service worker answers any other page's address with the app. */
export const writtenSincePath = "/since-the-switch.html";

/** Answers the owner's script for the switch, which carries the `RESTORE_TOKEN` secret, or a member
 *  who opens what was written since the switch, or gives null for anything else. */
export async function handleSwitch(request: Request): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === switchPath) return takeStep(request);
  if (pathname !== writtenSincePath) return null;
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }
  const session = await sessionIn(request);
  if (!session)
    return new Response("Sign in to Foyer first, then open this again.", { status: 401 });
  const store = documentsOf(request);
  if (await store.isConverting()) {
    return new Response("Foyer is being converted right now. Open this again once it's done.", {
      status: 503,
    });
  }
  const answer = answerPage(writtenSincePage(await store.writtenSince(session.member.id)));
  if (session.cookie) answer.headers.append("Set-Cookie", session.cookie);
  return answer;
}

const beingLoaded =
  "A copy is being loaded into the new app. Run the restore script again until it's done, then take this step.";

type Asked = { step?: unknown; start?: unknown; anyway?: unknown };

async function takeStep(request: Request): Promise<Response> {
  const refused = await refuseUnlessOwner(request);
  if (refused) return refused;
  let asked: Asked;
  try {
    asked = await request.json();
  } catch {
    return new Response("Send JSON.", { status: 400 });
  }
  const problem = await problemWith(request, asked);
  if (problem !== null) return new Response(problem, { status: 409 });
  if (asked.step === "copy") {
    const todays = householdOf(request.headers, new URL(request.url));
    const { frozen } = await todays.standing();
    const store = frozen?.switchedAt ? documentsOf(request) : todays;
    const copy = await (asked.start === true ? store.startCopy() : store.askedCopy());
    if ("problem" in copy) return new Response(copy.problem, { status: 409 });
    return Response.json(copy);
  }
  return Response.json(await standing(request));
}

async function problemWith(request: Request, { step, anyway }: Asked): Promise<string | null> {
  const todays = householdOf(request.headers, new URL(request.url));
  const store = documentsOf(request);
  switch (step) {
    case "status":
    case "copy":
      return null;
    case "freeze":
      return (await todays.freeze({ anyway: anyway === true }))?.problem ?? null;
    case "unfreeze": {
      const unfrozen = await todays.unfreeze();
      if (unfrozen) return unfrozen.problem;
      await store.wentBack(Date.now());
      return null;
    }
    case "switch": {
      const { frozen } = await todays.standing();
      if (frozen?.switchedAt) return null;
      if (!frozen) return "Freeze today's store first.";
      const why = await store.whyNotReady();
      return why ?? (await todays.switchOver())?.problem ?? null;
    }
    case "google":
      if (await store.isRestoring()) return beingLoaded;
      return (await todays.turnOnGoogle())?.problem ?? null;
    case "go-back": {
      const { frozen } = await todays.standing();
      const switched = await store.switched();
      if (!frozen?.switchedAt && !switched) return "The household hasn't switched.";
      if (await store.isRestoring()) return beingLoaded;
      if (frozen?.switchedAt || switched?.wentBackAt === null) await todays.goBack();
      await store.wentBack(Date.now());
      return null;
    }
    default:
      return "Say which step: status, copy, freeze, unfreeze, switch, google or go-back.";
  }
}

async function standing(request: Request) {
  const store = documentsOf(request);
  const todays = await householdOf(request.headers, new URL(request.url)).standing();
  return {
    ...{ frozenAt: null, switchedAt: null, ...todays.frozen },
    wentBackAt: (await store.switched())?.wentBackAt ?? null,
    devices: todays.devices,
    owesGoogle: todays.owesGoogle,
    google: await store.googleStanding(),
    notReady: await store.whyNotReady(),
  };
}
