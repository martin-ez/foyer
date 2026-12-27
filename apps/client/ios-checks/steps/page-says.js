// Fails unless the page that add-page.js added says LINES, as the app that connect-app.js connected
// reads it: each of its lines in order, each matching a line of LINES as a regular expression.
const address = `${BACKEND}/foyer.api.v1.ItemService/Get`;
const headers = {
  "Content-Type": "application/json",
  Authorization: `Bearer ${output.added.key}`,
};
const response = http.post(address, { headers, body: JSON.stringify({ id: output.page }) });
if (response.status !== 200) {
  throw new Error(`The local backend answered ${response.status} to ${address}: ${response.body}`);
}
const { document } = JSON.parse(response.body);
const said = document.rows.map((row) => row.line?.text ?? row.item?.title ?? "");
const wanted = LINES.trim().split("\n");
const isSame =
  said.length === wanted.length &&
  wanted.every((line, index) => new RegExp(`^${line}$`).test(said[index]));
if (!isSame) {
  throw new Error(`The page says:\n${said.join("\n")}\n\nIt should say:\n${wanted.join("\n")}`);
}
