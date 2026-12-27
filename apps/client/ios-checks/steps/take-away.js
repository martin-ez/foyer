// Deletes what add-above.js and add-page.js added, and disconnects the app they added it as.
const { key, ids } = output.added;
for (const [method, data] of [
  ["ItemService/Delete", { ids }],
  ["AuthService/Logout", {}],
]) {
  const address = `${BACKEND}/foyer.api.v1.${method}`;
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${key}` };
  const response = http.post(address, { headers, body: JSON.stringify(data) });
  if (response.status !== 200) {
    throw new Error(
      `The local backend answered ${response.status} to ${address}: ${response.body}`,
    );
  }
}
