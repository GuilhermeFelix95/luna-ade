// Measures long tasks (>50ms) while the Explorer sidebar opens and closes in a running dev
// desktop app. Usage: node scripts/measure-explorer-toggle.mjs [devtools-port]
// The port defaults to the one in .dev/user-data/DevToolsActivePort. The window must be visible.
import { readFileSync } from "node:fs";

const port =
  process.argv[2] ?? readFileSync(".dev/user-data/DevToolsActivePort", "utf8").split("\n")[0];
const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = pages.find((entry) => entry.type === "page");
const socket = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 0;
const pending = new Map();
socket.addEventListener("message", (message) => {
  const data = JSON.parse(message.data);
  pending.get(data.id)?.(data);
});
const evaluate = (expression) =>
  new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, (data) => resolve(data.result.result.value));
    socket.send(
      JSON.stringify({
        id,
        method: "Runtime.evaluate",
        params: { expression, returnByValue: true },
      }),
    );
  });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

socket.addEventListener("open", async () => {
  await evaluate(`window.__tasks = []; new PerformanceObserver((list) =>
    list.getEntries().forEach((e) => window.__tasks.push([Math.round(e.startTime - window.__base), Math.round(e.duration)]))
  ).observe({ entryTypes: ["longtask"] }); 1`);
  let worst = 0;
  for (const label of ["close", "open", "close", "open"]) {
    await evaluate(`window.__tasks.length = 0; window.__base = performance.now();
      document.querySelector('[data-testid="workspace-explorer-toggle"]').click(); 1`);
    await sleep(1500);
    const tasks = JSON.parse(await evaluate("JSON.stringify(window.__tasks)"));
    worst = Math.max(worst, ...tasks.map(([, duration]) => duration), 0);
    console.log(label, "long tasks [offset ms, duration ms]:", JSON.stringify(tasks));
  }
  console.log(worst > 0 ? `worst long task: ${worst}ms` : "no long tasks");
  process.exit(worst > 0 ? 1 : 0);
});
