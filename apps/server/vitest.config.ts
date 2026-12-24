import { env } from "node:process";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { unstable_readConfig } from "wrangler";

const wranglerConfigPath = "./wrangler.jsonc";

const settingsInPlaceOfDevVars: Record<string, string> = {
  HOUSEHOLD_MEMBERS: '["member@example.com", "housemate@example.com", "flatmate@example.com"]',
  GOOGLE_CLIENT_ID: "foyer-test.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
  DEV_SIGN_IN: "1",
  WEB_APP_DEV_SERVER: "",
  HOLDS_COPY: "0",
  CLOUDFLARE_ANALYTICS_TOKEN: "",
  CLOUDFLARE_ACCOUNT_ID: "",
  RESTORE_TOKEN: "",
};

const { vars, secrets } = unstable_readConfig({ config: wranglerConfigPath });
const unset = [...Object.keys(vars), ...(secrets?.required ?? [])].filter(
  (name) => !(name in settingsInPlaceOfDevVars),
);
if (unset.length > 0) {
  throw new Error(
    `Set ${unset.join(", ")} in apps/server/vitest.config.ts, so the tests don't take a value from .dev.vars.`,
  );
}

declare module "vitest" {
  interface ProvidedContext {
    searchRecorder: string;
  }
}

/** Runs the backend's tests in the Workers runtime, and its scripts' tests in Node. Wrangler still
 *  loads .dev.vars and says so, but every setting the backend reads is set here and overrides it, so
 *  the tests never use its values. */
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: wranglerConfigPath },
            remoteBindings: false,
            miniflare: {
              assets: { directory: "./test/web-app" },
              bindings: settingsInPlaceOfDevVars,
            },
          }),
        ],
        test: {
          name: "backend",
          include: ["test/**/*.test.ts"],
          provide: { searchRecorder: env.SEARCH_RECORDER ?? "" },
        },
      },
      { test: { name: "scripts", include: ["scripts/**/*.test.mjs"] } },
    ],
  },
});
