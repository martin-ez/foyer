// Adds COUNT tasks to the space IN, called NAME and a number from 1, right above its line that has
// WORDS in it, as an app connected by you@example.com would. Leaves its key and the tasks' ids in
// `output.added`, for take-away.js.
const call = (method, data, key) => {
  const address = `${BACKEND}/${method}`;
  const headers = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  const response = http.post(address, { headers, body: JSON.stringify(data) });
  if (response.status !== 200) {
    throw new Error(
      `The local backend answered ${response.status} to ${address}: ${response.body}`,
    );
  }
  return JSON.parse(response.body);
};

const email = encodeURIComponent("you@example.com");
const signedIn = http.get(`${BACKEND}/auth/dev?email=${email}&app=ipad`).headers.location;
const signInCode = decodeURIComponent(signedIn.split("code=")[1]);
const { token } = call("foyer.session.v1.SessionService/FinishSignIn", { code: signInCode });
const { key, code } = call("foyer.api.v1.AuthService/StartLogin", { name: "The simulator" });
const approved = { code, timeZone: "Europe/Madrid" };
call("foyer.documents.v1.ConnectionService/ApproveCode", approved, token);

const { document } = call("foyer.api.v1.SpaceService/Get", { space: IN }, key);
const { line } = document.rows.find((row) => row.line?.text.includes(WORDS));
const names = Array.from({ length: Number(COUNT) }, (_, index) => `${NAME} ${index + 1}`);
const markdown = names.map((name) => `- [ ] ${name}`).join("\n");
const { rows } = call("foyer.api.v1.LineService/Add", { before: line.id, markdown }, key);
output.added = { key, ids: rows.map((row) => row.item.id) };
