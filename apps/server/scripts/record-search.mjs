import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startRecorder } from "./search-recorder.mjs";

const {
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
  CLOUDFLARE_API_BASE_URL: cloudflare = "https://api.cloudflare.com/client/v4",
} = process.env;

if (!account || !token) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_API_TOKEN to one that runs Workers AI.");
  process.exit(1);
}

const recorder = await startRecorder({
  file: fileURLToPath(new URL("../test/recorded-answers.jsonl", import.meta.url)),
  run: `${cloudflare}/accounts/${account}/ai/run`,
  token,
});
const measuring = spawn(
  "vitest",
  ["run", "--project", "backend", "test/documents/search-benchmark.test.ts", "--update"],
  { env: { ...process.env, SEARCH_RECORDER: recorder.address }, stdio: "inherit" },
);
const code = await new Promise((resolve) => measuring.on("close", resolve));
const kept = recorder.keep(code === 0);
const { answers, units } = recorder.news;
console.log(`Asked for ${answers} new answers, with ${units.toFixed(1)} units, and kept ${kept}.`);
recorder.close();
process.exitCode = code;
