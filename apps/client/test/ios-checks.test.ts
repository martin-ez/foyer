import { afterEach, expect, it } from "vitest";
import {
  portAnswering,
  portNobodyAnswers,
  runWithPrograms,
  stopAnswering,
} from "./pretend-programs";

afterEach(stopAnswering);

const programs = {
  xcrun: 'echo "iPad Pro 11-inch (0A1B2C3D-0000-0000-0000-000000000000) (Booted)"',
  maestro: 'mkdir -p ios-checks/results && printf "maestro given %s\\n" "$@"',
};

const runChecks = (env: Record<string, string>, args?: string[]) =>
  runWithPrograms("ios-checks/run.sh", programs, env, args);

it("runs the flows against the backend and Expo's server its variables name", async () => {
  const backend = `http://localhost:${await portAnswering()}`;
  const expoPort = String(await portAnswering());
  const { exitCode, said } = await runChecks(
    { EXPO_PUBLIC_BACKEND_URL: backend, RCT_METRO_PORT: expoPort },
    ["ios-checks/smoke.yaml"],
  );
  expect(said).toContain(`maestro given BACKEND=${backend}\n`);
  expect(said).toContain(`maestro given EXPO_SERVER=http://localhost:${expoPort}\n`);
  expect(said).toContain("maestro given ios-checks/smoke.yaml\n");
  expect(exitCode).toBe(0);
});

it("runs all the flows when none is named", async () => {
  const { exitCode, said } = await runChecks({
    EXPO_PUBLIC_BACKEND_URL: `http://localhost:${await portAnswering()}`,
    RCT_METRO_PORT: String(await portAnswering()),
  });

  expect(said).toContain("maestro given ios-checks\n");
  expect(exitCode).toBe(0);
});

it("stops, saying where, when the backend doesn't answer", async () => {
  const backend = `http://localhost:${await portNobodyAnswers()}`;
  const expoPort = String(await portAnswering());
  const { exitCode, said } = await runChecks({
    EXPO_PUBLIC_BACKEND_URL: backend,
    RCT_METRO_PORT: expoPort,
  });
  expect(said).toContain(`The local backend doesn't answer at ${backend}.`);
  expect(said).not.toContain("maestro given");
  expect(exitCode).toBe(1);
});

it("stops, saying where, when Expo's server doesn't answer", async () => {
  const backend = `http://localhost:${await portAnswering()}`;
  const expoPort = String(await portNobodyAnswers());
  const { exitCode, said } = await runChecks({
    EXPO_PUBLIC_BACKEND_URL: backend,
    RCT_METRO_PORT: expoPort,
  });
  expect(said).toContain(
    `Expo's development server doesn't answer at http://localhost:${expoPort}.`,
  );
  expect(said).not.toContain("maestro given");
  expect(exitCode).toBe(1);
});
