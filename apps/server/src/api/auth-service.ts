import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";
import { type AuthService, LoginState } from "@foyer/shared/gen/foyer/api/v1/auth_pb";
import { connectionNameOf } from "../connection-service";
import { householdOfCall, unavailable } from "../signed-in";
import { actWithKey } from "./acting";

const secondsBetweenTries = 5;

/** Connects programs to Foyer as its members, who approve them at `/connect`. */
export const authService: ServiceImpl<typeof AuthService> = {
  async startLogin({ name }, context) {
    const asking = await householdOfCall(context).askToConnect(connectionNameOf(name));
    if (!asking) {
      throw new ConnectError(
        "Too many computers are waiting to connect. Try again in 10 minutes.",
        Code.ResourceExhausted,
      );
    }
    const { key, code, expiresAt } = asking;
    const page = new URL("/connect", context.url);
    const pageWithCode = new URL(page);
    pageWithCode.searchParams.set("code", code);
    return {
      key,
      code,
      address: page.href,
      addressWithCode: pageWithCode.href,
      expiresAt: timestampFromMs(expiresAt),
      secondsBetweenTries,
    };
  },

  async finishLogin({ key }, context) {
    const loggedIn = await householdOfCall(context).loggedIn(key);
    if (loggedIn === null) {
      throw new ConnectError(
        "This code doesn't work any more. A code lasts 10 minutes and works once.",
        Code.NotFound,
      );
    }
    if (loggedIn === "on-hold") throw unavailable();
    if (loggedIn === "waiting") return { state: LoginState.WAITING };
    if (loggedIn === "declined") return { state: LoginState.DECLINED };
    const { id, name } = loggedIn.member;
    return { state: LoginState.CONNECTED, member: { id, name } };
  },

  async getStatus(_, context) {
    const { member, connection } = await actWithKey(context, (store, key) =>
      store.connectionStatus(key),
    );
    return {
      member: { id: member.id, name: member.name },
      connectionName: connection.name,
      timeZone: connection.timeZone,
      connectedAt: timestampFromMs(connection.createdAt),
    };
  },

  async logout(_, context) {
    const { name } = await actWithKey(context, (store, key) => store.removeOwnConnection(key));
    return { connectionName: name };
  },
};
