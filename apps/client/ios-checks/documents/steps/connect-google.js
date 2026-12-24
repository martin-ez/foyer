// Connects you@example.com to the fake Google through the local backend's development address, with
// access to all that Foyer asks for, without the page that Google shows.
const email = encodeURIComponent("you@example.com");
const address = `${BACKEND}/auth/dev/connect-google-calendar?email=${email}`;
const response = http.post(address, { body: "" });
if (response.status !== 204) {
  throw new Error(`The local backend answered ${response.status} to ${address}`);
}
