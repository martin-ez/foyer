import { afterEach, expect, it } from "vitest";
import {
  portAnswering,
  portNobodyAnswers,
  runWithPrograms,
  stopAnswering,
} from "./pretend-programs";

afterEach(stopAnswering);

const emulator = "emulator-5554";
const phone = "28021JEGR01234";

function runChecks(devices: string[], env: Record<string, string>, args?: string[]) {
  const listed = devices.map((device) => `echo "${device}\tdevice"`).join("\n");
  const programs = {
    adb: `[ "$1" = devices ] || { echo "adb for $ANDROID_SERIAL: $*" >&2; exit 0; }\n${listed}`,
    maestro: 'mkdir -p android-checks/results && printf "maestro given %s\\n" "$@"',
  };
  const given = { ANDROID_HOME: "/nowhere", ...env };
  return runWithPrograms("android-checks/run.sh", programs, given, args);
}

const answering = async () => ({
  EXPO_PUBLIC_BACKEND_URL: `http://localhost:${await portAnswering()}`,
  RCT_METRO_PORT: String(await portAnswering()),
});

it("runs the flow of typing on the emulator, which reaches this computer's servers", async () => {
  const env = await answering();
  const { exitCode, said } = await runChecks([phone, emulator], env);

  const backendPort = new URL(env.EXPO_PUBLIC_BACKEND_URL).port;
  for (const port of [backendPort, env.RCT_METRO_PORT]) {
    expect(said).toContain(`adb for ${emulator}: reverse tcp:${port} tcp:${port}\n`);
  }
  expect(said).toContain(`maestro given --device\nmaestro given ${emulator}\n`);
  expect(said).toContain(`maestro given BACKEND=${env.EXPO_PUBLIC_BACKEND_URL}\n`);
  expect(said).toContain(`maestro given EXPO_SERVER=http://localhost:${env.RCT_METRO_PORT}\n`);
  expect(said).toContain("maestro given ios-checks/typing.yaml\n");
  expect(exitCode).toBe(0);
});

it("runs the flow it's given, on the emulator it's given", async () => {
  const env = { ...(await answering()), ANDROID_SERIAL: "emulator-5556" };
  const flow = "ios-checks/smoke.yaml";
  const { exitCode, said } = await runChecks([emulator, "emulator-5556"], env, [flow]);

  expect(said).toContain("maestro given emulator-5556\n");
  expect(said).toContain(`maestro given ${flow}\n`);
  expect(said).not.toContain("typing.yaml");
  expect(exitCode).toBe(0);
});

it.each([
  ["nothing", {}],
  ["the phone", { ANDROID_SERIAL: phone }],
])("never touches a phone, with %s asked for", async (_, asked) => {
  const { exitCode, said } = await runChecks([phone], { ...(await answering()), ...asked });

  expect(said).toContain("No Android emulator is running.");
  expect(said).not.toContain(`adb for ${phone}`);
  expect(said).not.toContain("maestro given");
  expect(exitCode).toBe(1);
});

it("stops, saying where, when the backend or Expo's server doesn't answer", async () => {
  const nobody = await portNobodyAnswers();
  const env = await answering();
  const noBackend = { ...env, EXPO_PUBLIC_BACKEND_URL: `http://localhost:${nobody}` };
  const noExpo = { ...env, RCT_METRO_PORT: String(nobody) };

  for (const [missing, who] of [
    [noBackend, "The local backend"],
    [noExpo, "Expo's development server"],
  ] as const) {
    const { exitCode, said } = await runChecks([emulator], missing);
    expect(said).toContain(`${who} doesn't answer at http://localhost:${nobody}.`);
    expect(said).not.toContain("maestro given");
    expect(exitCode).toBe(1);
  }
});
