// Adds an event called TITLE, today from 12:00 to 13:00, to the calendar called Foyer that
// you@example.com has in the fake Google, as if they added it in Google Calendar.
const address = `${BACKEND}/auth/dev/google/calendar`;
const page = http.get(address).body;
const calendar = page.split('<section aria-label="Foyer (dev:you@example.com)">')[1];
if (calendar === undefined) throw new Error(`There's no calendar called Foyer at ${address}`);
const noon = new Date();
noon.setHours(12, 0, 0, 0);
const event = {
  action: "add-event",
  calendar: calendar.match(/name="calendar" value="([^"]+)"/)[1],
  title: TITLE,
  starts: noon.toISOString(),
  ends: new Date(noon.getTime() + 60 * 60 * 1000).toISOString(),
};
const response = http.post(address, {
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: Object.keys(event)
    .map((field) => `${field}=${encodeURIComponent(event[field])}`)
    .join("&"),
});
if (response.status >= 400) {
  throw new Error(`The local backend answered ${response.status} to ${address}: ${response.body}`);
}
