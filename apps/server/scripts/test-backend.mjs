import { spawn } from "node:child_process";
import { createServer } from "node:http";

/** A backend that answers a script with these answers in turn, each a JSON body, or a `status` with
 *  a `text`, and what the script asked it. */
export async function answering(...answers) {
  const asked = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const piece of request) body += piece;
    const { method, url, headers } = request;
    asked.push({ method, url, token: headers.authorization, body: JSON.parse(body) });
    const { status = 200, text, ...step } = answers.shift() ?? { status: 404, text: "No more." };
    response.writeHead(status).end(text ?? JSON.stringify(step));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${server.address().port}`;
  return { asked, address, close: () => server.close() };
}

/** Runs a script with arguments and only these settings, and gives how it ended and what it said. */
export async function run(script, args, env) {
  const child = spawn(process.execPath, [script, ...args], {
    env: { PATH: process.env.PATH, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let said = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (piece) => {
      said += piece;
    });
  }
  const code = await new Promise((resolve) => child.on("close", resolve));
  return { code, said };
}
