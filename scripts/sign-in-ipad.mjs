// `pnpm sign-in-ipad [email]` signs a real iPad in to the local backend, with a one-time code that
// the iPad's camera reads as a QR code and opens in the development build. It runs until the code
// expires, because the local backend forgets its codes after about ten seconds without a request.
import qrcode from "qrcode-terminal";

const backend = "http://localhost:8787";
const codeLifetime = 60 * 1000;
const timeBetweenRequests = 3 * 1000;
const email = process.argv[2] ?? "you@example.com";

let returned;
try {
  returned = await fetch(`${backend}/auth/dev?email=${encodeURIComponent(email)}&app=ipad`, {
    redirect: "manual",
  });
} catch {
  fail(`The local backend doesn't answer at ${backend}. Start it first.`);
}
if (returned.status === 404) fail("The local backend doesn't let people sign in without Google.");
const answer = new URL(returned.headers.get("Location") ?? "foyer://signed-in");
const code = answer.searchParams.get("code");
if (!code) fail(`${email} can't sign in: ${answer.searchParams.get("error") ?? "no code"}.`);

const expiresAt = Date.now() + codeLifetime;
const link = `foyer://dev/sign-in?code=${encodeURIComponent(code)}`;
qrcode.generate(link, { small: true }, (drawn) => {
  console.log(drawn);
  console.log(`Scan this with the iPad's camera within a minute to sign in as ${email}.`);
  console.log("Keep this running until you've signed in, then stop it with Ctrl+C.");
});

while (Date.now() < expiresAt) {
  const pause = Math.min(timeBetweenRequests, expiresAt - Date.now());
  await new Promise((resolve) => setTimeout(resolve, pause));
  await keepHouseholdInMemory();
}
console.log("The code has expired. If you haven't signed in, run this again for another.");

async function keepHouseholdInMemory() {
  try {
    const answer = await fetch(`${backend}/auth/dev/strokes?page=none`);
    await answer.body?.cancel();
  } catch {
    fail("The local backend stopped, and the code with it. Start it, then run this again.");
  }
}

function fail(message) {
  console.error(message);
  console.error("docs/development.md explains how to record stroke fixtures on a real iPad.");
  process.exit(1);
}
