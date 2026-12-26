// Adds a task called TASK, from 15:00 to 16:00 today, and an event called EVENT, from 17:00 to 18:00,
// to the space IN, as the app that connect-app.js connected.
const now = new Date();
const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  .map((part) => String(part).padStart(2, "0"))
  .join("-");
const ids = [
  { title: TASK, dating: { date, time: "15:00" } },
  { title: EVENT, dating: { date, time: "17:00" }, page: true },
].map((added) => {
  const address = `${BACKEND}/foyer.api.v1.ItemService/Add`;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${output.added.key}`,
  };
  const response = http.post(address, { headers, body: JSON.stringify({ ...added, in: IN }) });
  if (response.status !== 200) {
    throw new Error(
      `The local backend answered ${response.status} to ${address}: ${response.body}`,
    );
  }
  return JSON.parse(response.body).item.id;
});
output.added = { ...output.added, ids: [...output.added.ids, ...ids] };
