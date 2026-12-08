import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const folder = dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({
  headless: true,
  executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
});
const page = await browser.newPage({
  viewport: { width: 1500, height: 1080 },
  deviceScaleFactor: 1,
});
await page.goto(new URL("./index.html", import.meta.url).href);
for (const id of ["workspace", "providers", "onboarding"]) {
  const board = page.locator(`#${id}`);
  await board.screenshot({ path: resolve(folder, `${id}.png`) });
}
await browser.close();
