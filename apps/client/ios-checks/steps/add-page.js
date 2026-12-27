// Adds a page called NAME to the space IN, with a line for each line of LINES, as the app that
// connect-app.js connected. Leaves its id in `output.page`, and with what take-away.js deletes.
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

const { item } = call("ItemService/Add", { in: IN, title: NAME, page: true });
call("LineService/Add", { in: item.id, markdown: LINES });
output.page = item.id;
output.added = { ...output.added, ids: [...output.added.ids, item.id] };
