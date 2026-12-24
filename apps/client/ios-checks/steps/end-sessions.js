// Ends every session of you@example.com through the local backend's development address, as if they
// had signed out on each of their devices.
const address = `${BACKEND}/auth/dev/end-sessions?email=${encodeURIComponent("you@example.com")}`;
const response = http.post(address, { body: "" });
if (response.status !== 204) {
  throw new Error(`The local backend answered ${response.status} to ${address}`);
}
