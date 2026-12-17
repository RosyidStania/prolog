import { chromium } from "playwright";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const dir = resolve("build/prolog-extension");
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
  args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
});
try {
  const worker = context.serviceWorkers()[0] ??
    await context.waitForEvent("serviceworker", { timeout: 15000 });
  const ready = await worker.evaluate(() =>
    chrome.action.onClicked.hasListeners() && chrome.tabs.onActivated.hasListeners() &&
    chrome.alarms.onAlarm.hasListeners() && chrome.windows.onFocusChanged.hasListeners()
  );
  assert.ok(ready, "Worker ekstensi belum aktif.");
  console.log("Prolog extension worker OK");
} finally {
  await context.close();
}
