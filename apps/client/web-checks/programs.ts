import type { Page } from "@playwright/test";

/** A program that asked to connect, with the code and the addresses it shows. */
export type Started = { key: string; code: string; address: string; addressWithCode: string };

/** Asks to connect a program to the household of whoever is signed in on a page. */
export async function startLogin(page: Page, name: string): Promise<Started> {
  const answer = await page.request.post("/foyer.api.v1.AuthService/StartLogin", {
    data: { name },
  });
  return answer.json();
}

/** Calls Foyer as a program with its key, such as `LineService/Add`. */
export function callWith(page: Page, key: string, method: string, data: object) {
  const headers = { Authorization: `Bearer ${key}` };
  return page.request.post(`/foyer.api.v1.${method}`, { headers, data });
}

/** Connects a program as whoever is signed in on a page, and gives its key. */
export async function connectProgram(page: Page): Promise<string> {
  const { key, code } = await startLogin(page, "A program");
  const data = { code, timeZone: "Europe/Madrid" };
  await page.request.post("/foyer.documents.v1.ConnectionService/ApproveCode", { data });
  return key;
}
