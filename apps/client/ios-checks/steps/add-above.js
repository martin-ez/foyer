// Adds COUNT tasks to the space IN, called NAME and a number from 1, right above its line that has
// WORDS in it, as the app that connect-app.js connected.
const call = (method, data) => {
  const address = `${BACKEND}/foyer.api.v1.${method}`;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${output.added.key}`,
  };
  const response = http.post(address, { headers, body: JSON.stringify(data) });
  if (response.status !== 200) {
    throw new Error(
      `The local backend answered ${response.status} to ${address}: ${response.body}`,
    );
  }
  return JSON.parse(response.body);
};

const { document } = call("SpaceService/Get", { space: IN });
const { line } = document.rows.find((row) => row.line?.text.includes(WORDS));
const names = Array.from({ length: Number(COUNT) }, (_, index) => `${NAME} ${index + 1}`);
const markdown = names.map((name) => `- [ ] ${name}`).join("\n");
const { rows } = call("LineService/Add", { before: line.id, markdown });
output.added = {
  ...output.added,
  ids: [...output.added.ids, ...rows.map((row) => row.item.id)],
};
