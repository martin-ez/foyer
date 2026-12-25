// Connects an app as you@example.com would, for the steps that add things as it. Leaves its key in
// `output.added`, with the ids of what they add, for take-away.js.
const call = (method, data, token) => {
  const address = `${BACKEND}/${method}`;
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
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
output.added = { key, ids: [] };
