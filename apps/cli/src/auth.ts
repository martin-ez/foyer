import type {
  FinishLoginRequestJson,
  FinishLoginResponseJson,
  GetStatusResponseJson,
  LogoutResponseJson,
  StartLoginRequestJson,
  StartLoginResponseJson,
} from "@foyer/shared/gen/foyer/api/v1/auth_pb";
import { ApiFailure, addressOf, call, callWith, keyFor } from "./api.ts";
import type { Answer, Command, Refusal, Root } from "./command.ts";
import { Failure } from "./failure.ts";
import type { Kept, Surroundings } from "./surroundings.ts";

const notConnected: Refusal = {
  when: "This computer isn't connected, or its connection was removed or unused for 90 days",
  whatToDo: "Connect it with foyer auth login.",
};

const shareUsedUp: Refusal = {
  when: "The programs connected to Foyer have used up their share of today",
  whatToDo: "Stop, and try again at the time it gives. Until then every try is refused.",
};

const login: Command = {
  name: "login",
  does: "Connects this computer to Foyer with a code that you approve in a browser.",
  options: [
    {
      name: "name",
      value: "name",
      does: "What Foyer calls this computer in Settings. It's the computer's own name if left out.",
    },
    {
      name: "no-browser",
      does: "Shows the address without opening it, to approve on another device.",
    },
  ],
  examples: [
    {
      run: "foyer auth login",
      answer: `Foyer opened in your browser, at https://foyer.example/connect.
Check that it shows this code, then choose Connect:

  KTRW-PLXN

Connected as Sam. It can do everything Sam can.`,
    },
    {
      run: 'foyer auth login --name "Build server" --no-browser',
      answer: `Open https://foyer.example/connect on any device and type this code:

  KTRW-PLXN

Connected as Sam. It can do everything Sam can.`,
    },
  ],
  refusals: [
    {
      when: "Nobody approves the code in 10 minutes",
      whatToDo: "Run foyer auth login again, for a new code.",
    },
    {
      when: "Someone chooses not to connect it",
      whatToDo: "Ask them before trying again. Nothing was connected.",
    },
    {
      when: "FOYER_KEY is set",
      whatToDo: "Commands already use that key. See who for with foyer auth status, or unset it.",
    },
  ],
  related: ["auth status", "auth logout"],
  async run(given, on) {
    if (on.environment.FOYER_KEY) {
      throw new Failure(
        "refused",
        "FOYER_KEY is set, so commands already use that key. Unset it to connect in another way.",
        "foyer auth status",
      );
    }
    const address = addressOf(on);
    const name = typeof given.name === "string" ? given.name : on.computerName;
    const asked = { name } satisfies StartLoginRequestJson;
    const login = await callWith<StartLoginResponseJson>(on, "AuthService/StartLogin", asked, null);
    const { key = "", code = "" } = login;
    const opened = !given["no-browser"] && (await on.openInBrowser(login.addressWithCode ?? ""));
    on.note(
      opened
        ? `Foyer opened in your browser, at ${login.address}.\nCheck that it shows this code, then choose Connect:\n\n  ${code}\n`
        : `Open ${login.address} on any device and type this code:\n\n  ${code}\n`,
    );
    const member = await untilAnswered(login, on);
    const before = await on.kept.read();
    await keep({ address, key }, on);
    if (before?.address === address) await forgetConnection(before.key, on);
    const who = member?.name ?? "";
    return {
      json: { address, member, connectionName: name.trim() },
      text: `Connected as ${who}. It can do everything ${who} can.`,
    };
  },
};

const logout: Command = {
  name: "logout",
  does: "Removes this computer's connection to Foyer, whose key stops working at once.",
  options: [],
  examples: [
    {
      run: "foyer auth logout",
      answer: `Removed "Sam's laptop". This computer is no longer connected to Foyer.`,
    },
    {
      run: "foyer auth logout --json",
      answer: `{
  "connectionName": "Sam's laptop"
}`,
    },
  ],
  refusals: [
    {
      when: "This computer isn't connected",
      whatToDo: "Nothing is left to do.",
    },
    {
      when: shareUsedUp.when,
      whatToDo:
        "Remove the connection in Foyer's Settings, under Connected apps, or try again at the time it gives.",
    },
  ],
  related: ["auth login", "auth status"],
  async run(_, on) {
    const key = await keyFor(addressOf(on), on);
    let answer: Answer;
    try {
      const json = await call<LogoutResponseJson>(on, "AuthService/Logout", {});
      const text = `Removed "${json.connectionName}". This computer is no longer connected to Foyer.`;
      answer = { json, text };
    } catch (failure) {
      const hadEnded = failure instanceof ApiFailure && failure.code === "unauthenticated";
      if (!hadEnded || !key || on.environment.FOYER_KEY) throw failure;
      answer = { json: {}, text: "This computer's connection had already ended." };
    }
    if (!on.environment.FOYER_KEY) await on.kept.forget();
    return answer;
  },
};

const status: Command = {
  name: "status",
  does: "Says who this computer acts for in Foyer.",
  options: [],
  examples: [
    {
      run: "foyer auth status",
      answer: `Connected to https://foyer.example as Sam.
Name in Settings: Sam's laptop
Connected on: 2 December 2026
Time zone of its days: Europe/Madrid`,
    },
    {
      run: "foyer auth status --json",
      answer: `{
  "address": "https://foyer.example",
  "member": {
    "id": "019ae0f4-6c00-7a51-8d3e-2f9b61c07d44",
    "name": "Sam"
  },
  "connectionName": "Sam's laptop",
  "timeZone": "Europe/Madrid",
  "connectedAt": "2026-12-02T09:30:00Z"
}`,
    },
  ],
  refusals: [notConnected, shareUsedUp],
  related: ["auth login", "auth logout"],
  async run(_, on) {
    const address = addressOf(on);
    const found = await call<GetStatusResponseJson>(on, "AuthService/GetStatus", {});
    const { member, connectionName, timeZone, connectedAt = "" } = found;
    const connectedOn = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone }).format(
      Date.parse(connectedAt),
    );
    return {
      json: { address, ...found },
      text: `Connected to ${address} as ${member?.name}.
Name in Settings: ${connectionName}
Connected on: ${connectedOn}
Time zone of its days: ${timeZone}`,
    };
  },
};

/** Connecting this computer to Foyer. */
export const auth: Root = {
  name: "auth",
  does: "Connects this computer to Foyer, and says who it acts for.",
  about: `A connected computer can do everything that whoever approved it can. They see it, and can remove it, in Foyer's Settings under Connected apps.

Where nobody can approve a code, such as in the cloud, make a key there instead and set FOYER_KEY to it. FOYER_ADDRESS says where Foyer is, when this command wasn't installed from it.`,
  commands: [login, status, logout],
};

async function untilAnswered(login: StartLoginResponseJson, on: Surroundings) {
  const { key = "", expiresAt = "", secondsBetweenTries = 5 } = login;
  const asked = { key } satisfies FinishLoginRequestJson;
  for (;;) {
    await on.wait(secondsBetweenTries);
    const answered = await finish(asked, on);
    if (answered?.state === "LOGIN_STATE_CONNECTED") return answered.member;
    if (answered?.state === "LOGIN_STATE_DECLINED") {
      throw new Failure(
        "refused",
        "Someone chose not to connect this computer. Ask them before trying again.",
        "foyer auth login",
      );
    }
    if (on.now() > Date.parse(expiresAt)) throw codeEnded();
  }
}

async function finish(asked: FinishLoginRequestJson, on: Surroundings) {
  try {
    return await callWith<FinishLoginResponseJson>(on, "AuthService/FinishLogin", asked, null);
  } catch (failure) {
    if (failure instanceof ApiFailure && failure.code === "not_found") throw codeEnded();
    if (failure instanceof Failure && failure.kind === "unreachable") return null;
    throw failure;
  }
}

function codeEnded(): Failure {
  return new Failure(
    "refused",
    "Nobody approved the code in its 10 minutes. Get a new one.",
    "foyer auth login",
  );
}

async function keep(kept: Kept, on: Surroundings): Promise<void> {
  try {
    await on.kept.write(kept);
  } catch (error) {
    await forgetConnection(kept.key, on);
    throw new Failure(
      "unexpected",
      `This computer couldn't keep its key, so it isn't connected: ${error instanceof Error ? error.message : error}`,
      "foyer auth login",
    );
  }
}

async function forgetConnection(key: string, on: Surroundings): Promise<void> {
  try {
    await callWith<LogoutResponseJson>(on, "AuthService/Logout", {}, key);
  } catch (failure) {
    if (!(failure instanceof Failure)) throw failure;
  }
}
