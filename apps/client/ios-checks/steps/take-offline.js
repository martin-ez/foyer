// Takes the devices of the member who signs in as EMAIL, you@example.com unless given, offline for
// SECONDS seconds, through the local backend's development address. Zero seconds brings them back.
const email = typeof EMAIL === "undefined" ? "you@example.com" : EMAIL;
const address = `http://localhost:8787/auth/dev/take-offline?email=${encodeURIComponent(email)}&seconds=${SECONDS}`;
const response = http.post(address, { body: "" });
if (response.status !== 204) {
  throw new Error(`The local backend answered ${response.status} to ${address}`);
}
