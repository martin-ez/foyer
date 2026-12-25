import type { MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError, type HandlerContext, type ServiceImpl } from "@connectrpc/connect";
import { connectionNameProblem } from "@foyer/shared";
import type {
  ConnectionSchema,
  ConnectionService,
} from "@foyer/shared/gen/foyer/documents/v1/connection_pb";
import { type Connection, erasedWhen } from "./connections";
import { type AppAsking, readAsking } from "./connector/asking";
import { householdOfCall, signedInMember } from "./signed-in";
import { checkTimeZone } from "./time-zone";

/** Lets the member signed in connect programs to Foyer as themselves, see and remove those they
 *  connected, and take back what those did. */
export const connectionService: ServiceImpl<typeof ConnectionService> = {
  async lookUpCode({ code }, context) {
    const { store } = await signedIn(context);
    const asking = await store.lookUpCode(code);
    if (!asking) throw codeEnded();
    return { name: asking.name, code: asking.code };
  },

  async approveCode({ code, timeZone }, context) {
    const { store, memberId } = await signedIn(context);
    checkTimeZone(timeZone);
    if (!(await store.approveCode(memberId, code, timeZone))) throw codeEnded();
    return {};
  },

  async declineCode({ code }, context) {
    const { store } = await signedIn(context);
    if (!(await store.declineCode(code))) throw codeEnded();
    return {};
  },

  async lookUpApp({ asked }, context) {
    await signedIn(context);
    const { name, publisher, goesTo, answerWith } = await appAsking(asked, context);
    return { name, publisher, goesTo, declineAddress: answerWith({ error: "access_denied" }) };
  },

  async approveApp({ asked, timeZone }, context) {
    const { store, memberId } = await signedIn(context);
    checkTimeZone(timeZone);
    const { answerWith, clientId, name, redirectUri, codeChallenge } = await appAsking(
      asked,
      context,
    );
    const app = { clientId, name, redirectUri, codeChallenge };
    return { address: answerWith({ code: await store.allowApp(memberId, app, timeZone) }) };
  },

  async makeKey({ name, timeZone }, context) {
    const { store, memberId } = await signedIn(context);
    checkTimeZone(timeZone);
    const { key, connection } = await store.makeConnection(
      memberId,
      connectionNameOf(name),
      timeZone,
    );
    return { key, connection: messageOf(connection) };
  },

  async listConnections(_, context) {
    const { store, memberId } = await signedIn(context);
    return { connections: (await store.connectionsOf(memberId)).map(messageOf) };
  },

  async removeConnection({ id }, context) {
    const { store, memberId } = await signedIn(context);
    await store.removeConnection(memberId, id);
    return {};
  },

  async restoreConnection({ id }, context) {
    const { store, memberId } = await signedIn(context);
    if (await store.restoreConnection(memberId, id)) return {};
    throw new ConnectError("That connection has ended for good. Connect it again.", Code.NotFound);
  },

  async listActions({ connectionId }, context) {
    const { store, memberId } = await signedIn(context);
    const actions = await store.actionsOf(memberId, connectionId, mostActions);
    if (!actions) throw new ConnectError("There's no such connection.", Code.NotFound);
    return {
      actions: actions.map(({ at, ...action }) => ({ ...action, at: timestampFromMs(at) })),
    };
  },

  async undoAction({ connectionId, actionId }, context) {
    const { store, memberId } = await signedIn(context);
    const undone = await store.undoAction(memberId, connectionId, actionId);
    if (!undone) throw new ConnectError("There's no such action to undo.", Code.NotFound);
    if (!("stays" in undone)) return {};
    return { stays: undone.stays.replace(/\.$/, ""), onlyForNow: undone.onlyForNow };
  },
};

const mostActions = 500;

/** The name a connection asks for, trimmed. Fails as an invalid argument when it can't have it. */
export function connectionNameOf(asked: string): string {
  const name = asked.trim();
  const problem = connectionNameProblem(name);
  if (problem) throw new ConnectError(problem, Code.InvalidArgument);
  return name;
}

async function appAsking(asked: string, { url }: HandlerContext): Promise<AppAsking> {
  const asking = await readAsking(asked, new URL(url).origin);
  if (asking) return asking;
  throw new ConnectError("This isn't an app that can connect.", Code.InvalidArgument);
}

async function signedIn(context: HandlerContext) {
  const member = await signedInMember(context);
  return { store: householdOfCall(context), memberId: member.id };
}

function codeEnded(): ConnectError {
  return new ConnectError(
    "That code doesn't work any more. A code lasts 10 minutes and works once.",
    Code.NotFound,
  );
}

function messageOf(connection: Connection): MessageInitShape<typeof ConnectionSchema> {
  const { id, name, createdAt, lastUsedAt, removedAt } = connection;
  const erasedAt = erasedWhen(connection);
  return {
    id,
    name,
    connectedAt: timestampFromMs(createdAt),
    lastUsedAt: lastUsedAt === null ? undefined : timestampFromMs(lastUsedAt),
    removedAt: removedAt === null ? undefined : timestampFromMs(removedAt),
    erasedAt: erasedAt === null ? undefined : timestampFromMs(erasedAt),
  };
}
