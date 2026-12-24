import { describe, expect, it } from "vitest";
import {
  type App,
  appInStatus,
  buildSettings,
  callsItsBackend,
  checkEvery,
  commitsToInstall,
  installedOver,
  isDue,
  jobPath,
  launchAgent,
  pickIPad,
  previewFor,
  readInstalledFile,
  renewBefore,
  shouldWarn,
  signingAdvice,
  signingProblem,
  warnBefore,
} from "../scripts/ipad-plan.mjs";

const now = Date.parse("2026-12-13T12:00:00Z");
const hour = 60 * 60 * 1000;
const endingIn = (time: number) => ({ expires: new Date(now + time).toISOString() });

const build = (app: App, commit: string, changed = false) => ({
  app,
  commit,
  changed,
  installedAt: "2026-12-11T12:00:00Z",
  expires: "2026-12-18T12:00:00Z",
});

describe("appInStatus", () => {
  it("reads which app the household uses from the backend's answer", () => {
    const answer = (usualApp: string) => JSON.stringify({ app: "Foyer", storage: "ok", usualApp });

    expect(appInStatus(answer("USUAL_APP_NEW"))).toBe("new");
    expect(appInStatus(answer("USUAL_APP_TODAYS"))).toBe("todays");
  });

  it.each(["", "<html>", "null", '{"app":"Foyer"}', '{"usualApp":"USUAL_APP_UNSPECIFIED"}'])(
    "knows when the answer doesn't say, as %j",
    (answer) => {
      expect(appInStatus(answer)).toBeUndefined();
    },
  );
});

describe("what's installed", () => {
  it("is today's app in a file from before there were two", () => {
    const { app: _, ...file } = build("todays", "a1");

    expect(readInstalledFile(JSON.stringify(file))).toEqual({
      ...build("todays", "a1"),
      lastCommits: { todays: "a1" },
    });
    expect(readInstalledFile(JSON.stringify({ ...file, changed: true })).lastCommits).toEqual({});
  });

  it("is the new app in a trial's file from before the app was named there", () => {
    const { app: _, ...file } = { ...build("new", "t1"), trial: "https://trial.example" };

    expect(readInstalledFile(JSON.stringify(file))).toEqual({
      ...build("new", "t1"),
      trial: "https://trial.example",
      lastCommits: {},
    });
  });

  it("keeps the last commit of each app through a trial, and forgets the trial after it", () => {
    const todays = installedOver(build("todays", "a1"), undefined);
    const trial = installedOver({ ...build("new", "t1"), trial: "https://trial.example" }, todays);
    const after = installedOver(build("todays", "d4"), trial);

    expect(trial).toMatchObject({ trial: "https://trial.example", lastCommits: { todays: "a1" } });
    expect(after).toEqual({ ...build("todays", "d4"), lastCommits: { todays: "d4" } });
  });

  it("keeps the last commit of each app, leaving out builds with uncommitted changes", () => {
    const todays = installedOver(build("todays", "a1"), undefined);
    const switched = installedOver(build("new", "b2"), todays);
    const tried = installedOver(build("new", "c3", true), switched);

    expect(readInstalledFile(JSON.stringify(tried))).toEqual({
      ...build("new", "c3", true),
      lastCommits: { todays: "a1", new: "b2" },
    });
  });
});

describe("commitsToInstall", () => {
  const todays = installedOver(build("todays", "a1"), undefined);
  const switched = installedOver(build("new", "b2"), todays);

  it("installs main, or the last commit of the same app when main doesn't build", () => {
    expect(commitsToInstall("todays", todays, "d4")).toEqual(["d4", "a1"]);
    expect(commitsToInstall("new", switched, "d4")).toEqual(["d4", "b2"]);
  });

  it("goes back to today's app as the iPad last had it", () => {
    expect(commitsToInstall("todays", switched, "d4")).toEqual(["a1", "d4"]);
  });

  it("ends a trial with main, then today's last commit, or the trial's own when there's none", () => {
    const tried = { ...build("new", "t1"), trial: "https://trial.example" };

    expect(commitsToInstall("todays", installedOver(tried, todays), "d4")).toEqual(["d4", "a1"]);
    expect(commitsToInstall("todays", installedOver(tried, undefined), "d4")).toEqual(["d4", "t1"]);
  });

  it("has only main without another commit that worked", () => {
    expect(commitsToInstall("todays", undefined, "d4")).toEqual(["d4"]);
    expect(commitsToInstall("new", todays, "d4")).toEqual(["d4"]);
    expect(commitsToInstall("todays", todays, "a1")).toEqual(["a1"]);
  });
});

describe("isDue", () => {
  it("renews at once when these scripts installed nothing yet", () => {
    expect(isDue(undefined, now)).toBe(true);
  });

  it("waits while more of the signature is left than it renews before", () => {
    expect(isDue(endingIn(renewBefore + hour), now)).toBe(false);
  });

  it("renews once less is left, or the signature has ended", () => {
    expect(isDue(endingIn(renewBefore - hour), now)).toBe(true);
    expect(isDue(endingIn(-hour), now)).toBe(true);
  });
});

describe("shouldWarn", () => {
  it("stays quiet while a failed renewal has time to try again", () => {
    expect(shouldWarn(endingIn(warnBefore + hour), now, false)).toBe(false);
  });

  it("warns once the signature is about to end, or has ended", () => {
    expect(shouldWarn(endingIn(warnBefore - hour), now, false)).toBe(true);
    expect(shouldWarn(endingIn(-hour), now, false)).toBe(true);
  });

  it("always warns when only the owner can fix it", () => {
    expect(shouldWarn(endingIn(renewBefore), now, true)).toBe(true);
    expect(shouldWarn(undefined, now, true)).toBe(true);
  });
});

const ipad = (name: string, udid: string, tunnelState = "disconnected") => ({
  identifier: `id-${udid}`,
  deviceProperties: { name },
  hardwareProperties: { udid, reality: "physical", deviceType: "iPad" },
  connectionProperties: { tunnelState },
});
const simulator = {
  identifier: "sim",
  deviceProperties: { name: "iPad Pro 11-inch (M4)" },
  hardwareProperties: { udid: "sim", reality: "simulated", deviceType: "iPad" },
  connectionProperties: { tunnelState: "connected" },
};
const phone = {
  identifier: "phone",
  deviceProperties: { name: "Phone" },
  hardwareProperties: { udid: "phone", reality: "physical", deviceType: "iPhone" },
  connectionProperties: { tunnelState: "connected" },
};

describe("pickIPad", () => {
  it("picks the only real iPad, leaving out simulators and phones", () => {
    expect(pickIPad([simulator, phone, ipad("Kitchen", "0001")], undefined)).toEqual({
      ipad: { id: "id-0001", udid: "0001", name: "Kitchen", reachable: true },
    });
  });

  it("says when no iPad is paired", () => {
    const picked = pickIPad([simulator, phone], undefined);
    expect(picked).toEqual({ problem: expect.stringContaining("No iPad is paired") });
  });

  it("asks which iPad when several are paired, naming them", () => {
    const picked = pickIPad([ipad("Kitchen", "0001"), ipad("Desk", "0002")], undefined);
    expect("problem" in picked && picked.problem).toMatch(/Kitchen \(0001\), Desk \(0002\)/);
  });

  it("picks the iPad named, by its name, identifier or UDID", () => {
    const ipads = [ipad("Kitchen", "0001"), ipad("Desk", "0002")];
    for (const wanted of ["Desk", "id-0002", "0002"]) {
      expect(pickIPad(ipads, wanted)).toMatchObject({ ipad: { udid: "0002" } });
    }
  });

  it("says when the iPad named isn't paired", () => {
    const picked = pickIPad([ipad("Kitchen", "0001")], "Desk");
    expect("problem" in picked && picked.problem).toMatch(/called Desk.*Kitchen/);
  });

  it("knows an iPad away from this Mac can't be reached", () => {
    const picked = pickIPad([ipad("Kitchen", "0001", "unavailable")], undefined);
    expect(picked).toMatchObject({ ipad: { reachable: false } });
  });
});

describe("signingProblem", () => {
  it("finds the line where Xcode couldn't sign the app", () => {
    const output = [
      "CompileSwift normal arm64",
      '/foyer/ios/Foyer.xcodeproj: error: No Account for Team "ABCDE12345". Add a new account.',
      "** BUILD FAILED **",
    ].join("\n");
    expect(signingProblem(output)).toBe(
      '/foyer/ios/Foyer.xcodeproj: error: No Account for Team "ABCDE12345". Add a new account.',
    );
  });

  it("finds Apple's answer first when Xcode couldn't get a signature from it", () => {
    const answer =
      "/foyer/ios/Foyer.xcodeproj: error: Communication with Apple failed: Your team has no devices from which to generate a provisioning profile.";
    const output = [
      answer,
      "/foyer/ios/Foyer.xcodeproj: error: No profiles for 'io.example.foyer' were found",
    ].join("\n");
    expect(signingProblem(output)).toBe(answer);
  });

  it("finds nothing when the build failed for another reason", () => {
    const output = [
      "/foyer/src/app.tsx: error: Unexpected token",
      "Signing Identity: Apple Development",
      "** BUILD FAILED **",
    ].join("\n");
    expect(signingProblem(output)).toBeUndefined();
  });
});

describe("signingAdvice", () => {
  it("says to sign in to Xcode again when it lost the Apple account", () => {
    for (const problem of [
      'error: No Account for Team "ABCDE12345".',
      "error: Your session has expired. Please log in.",
    ]) {
      expect(signingAdvice(problem)).toMatch(/sign in to the Apple account/);
    }
  });

  it("says to plug the iPad in when the team has no device to sign for", () => {
    const problem = "error: Communication with Apple failed: Your team has no devices.";
    expect(signingAdvice(problem)).toMatch(/Plug the iPad into this Mac/);
  });
});

describe("jobPath", () => {
  it("keeps the path's folders once each, without the checkout's packages", () => {
    const path = [
      "/foyer/node_modules/.bin",
      "/foyer/apps/client/node_modules/.bin",
      "/opt/homebrew/bin",
      "/usr/bin",
      "/opt/homebrew/bin",
      "",
    ].join(":");
    expect(jobPath(path)).toBe("/opt/homebrew/bin:/usr/bin");
  });
});

describe("launchAgent", () => {
  const settings = {
    label: "io.github.example.ipad",
    command: ["/usr/bin/caffeinate", "-i", "/opt/homebrew/bin/pnpm", "refresh"],
    env: { PATH: "/usr/bin", EXPO_PUBLIC_BACKEND_URL: "https://example.com/?a=1&b=<2>" },
    log: "/Users/someone/Library/Logs/Foyer/ipad.log",
  };
  const job = launchAgent(settings);

  it("runs the command every checkEvery seconds, with its settings, writing to the log", () => {
    expect(readJob(job)).toEqual({
      Label: settings.label,
      ProgramArguments: settings.command,
      EnvironmentVariables: settings.env,
      StartInterval: checkEvery,
      StandardOutPath: settings.log,
      StandardErrorPath: settings.log,
    });
  });

  it("escapes what XML would read as markup", () => {
    expect(job).not.toMatch(/<2>|&b=/);
  });
});

function readJob(xml: string): Record<string, unknown> {
  const text = (raw = "") =>
    raw.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  const entries = (raw: string) =>
    [
      ...raw.matchAll(
        /<key>(.*?)<\/key>\s*(<string>.*?<\/string>|<integer>.*?<\/integer>|<array>[\s\S]*?<\/array>|<dict>[\s\S]*?<\/dict>)/g,
      ),
    ].map(([, key = "", value = ""]): [string, unknown] => [text(key), read(value)]);
  const read = (value: string): unknown => {
    if (value.startsWith("<integer>")) return Number(value.replace(/<\/?integer>/g, ""));
    if (value.startsWith("<string>"))
      return text(value.slice("<string>".length, -"</string>".length));
    if (value.startsWith("<array>"))
      return [...value.matchAll(/<string>(.*?)<\/string>/g)].map((match) => text(match[1]));
    return Object.fromEntries(entries(value.slice("<dict>".length)));
  };
  const top = xml.slice(xml.indexOf("<dict>") + "<dict>".length, xml.lastIndexOf("</dict>"));
  return Object.fromEntries(entries(top));
}

const household = "https://foyer.home.workers.dev";
const preview = "https://preview-foyer.home.workers.dev";

describe("previewFor", () => {
  it("finds the preview beside the household's address", () => {
    expect(previewFor(household, undefined)).toEqual({ preview });
    expect(previewFor(`${household}/`, undefined)).toEqual({ preview });
  });

  it("takes the preview that's named, without what follows its address", () => {
    expect(previewFor(household, "https://trial.example/new")).toEqual({
      preview: "https://trial.example",
    });
  });

  it("asks for a name when the household's address doesn't say where its preview is", () => {
    expect(previewFor("https://foyer.example", undefined)).toEqual({
      problem: expect.stringContaining("Name the preview's address"),
    });
  });

  it.each([household, `${household}/`, "https://FOYER.home.workers.dev/new"])(
    "never takes the household itself, named as %s",
    (named) => {
      expect(previewFor(household, named)).toEqual({
        problem: expect.stringContaining("the household's own address"),
      });
    },
  );

  it.each(["http://trial.example", "trial.example", ""])("refuses %j", (named) => {
    expect(previewFor("https://foyer.example", named)).toHaveProperty("problem");
  });
});

describe("buildSettings", () => {
  it("builds either app for the household", () => {
    const settings = { EXPO_PUBLIC_BACKEND_URL: household, EXPO_PUBLIC_IPAD_TRIAL: "" };

    expect(buildSettings(household, "todays")).toEqual({ ...settings, EXPO_PUBLIC_IPAD_APP: "" });
    expect(buildSettings(household, "new")).toEqual({ ...settings, EXPO_PUBLIC_IPAD_APP: "new" });
  });

  it("builds the new app for a trial, which keeps its things apart", () => {
    expect(buildSettings(household, "new", preview)).toEqual({
      EXPO_PUBLIC_BACKEND_URL: preview,
      EXPO_PUBLIC_IPAD_APP: "new",
      EXPO_PUBLIC_IPAD_TRIAL: "1",
    });
  });
});

describe("callsItsBackend", () => {
  const bundleCalling = (...addresses: string[]) => Buffer.from(`\0${addresses.join("\0")}\0`);

  it("takes a build for the household that calls it", () => {
    expect(callsItsBackend(bundleCalling(household), household, undefined)).toBe(true);
    expect(callsItsBackend(bundleCalling(preview), household, undefined)).toBe(false);
  });

  it("takes a trial that calls its preview alone", () => {
    expect(callsItsBackend(bundleCalling(preview), household, preview)).toBe(true);
    expect(callsItsBackend(bundleCalling(household), household, preview)).toBe(false);
    expect(callsItsBackend(bundleCalling(preview, household), household, preview)).toBe(false);
  });
});
