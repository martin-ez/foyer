import { reset } from "cloudflare:test";
import { signedOutCloseCode } from "@foyer/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { backendUrl, localBackendUrl, requestBackend } from "./backend";
import { Device, openConnection, signIn } from "./sync-device";

const alex = "member@example.com";
const sam = "housemate@example.com";

const devices: Device[] = [];

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  await reset();
});

async function connect(token: string): Promise<Device> {
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return device;
}

function takeOffline(email: string, seconds: string, url = localBackendUrl, method = "POST") {
  const query = `email=${encodeURIComponent(email)}&seconds=${seconds}`;
  return requestBackend(`${url}/auth/dev/take-offline?${query}`, { method });
}

function endSessions(email: string, url = localBackendUrl, method = "POST") {
  const query = `email=${encodeURIComponent(email)}`;
  return requestBackend(`${url}/auth/dev/end-sessions?${query}`, { method });
}

function connecting(token: string): Promise<Response> {
  return openConnection({ Authorization: `Bearer ${token}` });
}

describe("taking a member offline locally", () => {
  it("closes their connections as a lost connection would, and leaves others connected", async () => {
    const alexs = await signIn(alex);
    const sams = await signIn(sam);
    const alexsDevice = await connect(alexs.token);
    const samsDevice = await connect(sams.token);

    const taken = await takeOffline(alex, "30");

    expect(taken.status).toBe(204);
    const closed = await alexsDevice.closed;
    expect(closed.code).not.toBe(signedOutCloseCode);
    expect(await samsDevice.pull(0)).toBeDefined();
  });

  it("refuses their connections for the seconds given, then lets them connect again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 11, 6, 12));
    const { token } = await signIn(alex);
    await takeOffline(alex, "30");

    vi.setSystemTime(Date.UTC(2026, 11, 6, 12, 0, 29));
    const refused = await connecting(token);
    vi.setSystemTime(Date.UTC(2026, 11, 6, 12, 0, 31));
    const accepted = await connecting(token);

    expect(refused.status).toBe(503);
    expect(refused.webSocket).toBeNull();
    expect(accepted.status).toBe(101);
    accepted.webSocket?.accept();
    accepted.webSocket?.close();
  });

  it("lets them connect again at once when given no seconds", async () => {
    const { token } = await signIn(alex);
    await takeOffline(alex, "60");

    const ended = await takeOffline(alex, "0");
    const device = Device.from(await connecting(token));
    devices.push(device);

    expect(ended.status).toBe(204);
    expect(await device.welcome()).toBeGreaterThanOrEqual(0);
  });

  it("is refused without an email or seconds", async () => {
    expect((await takeOffline("", "30")).status).toBe(400);
    expect((await takeOffline(alex, "")).status).toBe(400);
    expect((await takeOffline(alex, "-1")).status).toBe(400);
  });

  it("isn't there on a deployed backend, and only takes a POST", async () => {
    const { token } = await signIn(alex);

    const deployed = await takeOffline(alex, "30", backendUrl);
    const asked = await takeOffline(alex, "30", localBackendUrl, "GET");
    const device = Device.from(await connecting(token));
    devices.push(device);

    expect(deployed.status).toBe(404);
    expect(asked.status).toBe(405);
    expect(await device.welcome()).toBeGreaterThanOrEqual(0);
  });
});

describe("ending a member's sessions locally", () => {
  it("signs them out on every device, and nobody else", async () => {
    const alexs = await signIn(alex);
    const todays = await connect(alexs.token);
    const sams = await connect((await signIn(sam)).token);

    const ended = await endSessions(alex);

    expect(ended.status).toBe(204);
    expect((await todays.closed).code).toBe(signedOutCloseCode);
    const again = await Device.connect(alexs.token);
    expect((await again.closed).code).toBe(signedOutCloseCode);
    expect(await sams.pull(0)).toBeDefined();
  });

  it("lets them sign in again", async () => {
    await signIn(alex);
    await endSessions(alex);

    const device = await connect((await signIn(alex)).token);

    expect(await device.pull(0)).toBeDefined();
  });

  it("isn't there on a deployed backend, and takes only a POST with an email", async () => {
    const { token } = await signIn(alex);

    const deployed = await endSessions(alex, backendUrl);
    const asked = await endSessions(alex, localBackendUrl, "GET");
    const without = await endSessions("");

    expect([deployed.status, asked.status, without.status]).toEqual([404, 405, 400]);
    expect(await (await connect(token)).pull(0)).toBeDefined();
  });
});
