import { activityFor, closeInterval } from "./activity.mjs";
import { origin } from "./origin.mjs";

async function badge(text, title) {
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

async function sample(toggle = false) {
  const now = Date.now();
  const state = await chrome.storage.session.get(["userId", "open", "pending"]);
  let { userId, open, pending = [] } = state;
  if (!userId && !toggle) return;
  const stopping = Boolean(userId && toggle);
  if (!userId) {
    const response = await fetch(origin + "/api/auth/me", { credentials: "include", redirect: "error" });
    if (!response.ok) throw new Error("Login diperlukan");
    userId = (await response.json()).user?.id;
    if (!userId) throw new Error("Login diperlukan");
    await chrome.alarms.create("sample", { periodInMinutes: 0.5 });
  }

  const win = !stopping && await chrome.windows.getLastFocused();
  const [tab] = win?.focused ? await chrome.tabs.query({ active: true, windowId: win.id }) : [];
  const activity = activityFor(tab?.url);
  if (open && (!activity || open.tabId !== tab.id || open.activity.platform !== activity.platform ||
      now - open.lastSeen > 90000 || now - open.start >= 3600000)) {
    const closed = closeInterval(open, now);
    if (closed) pending.push({ ...closed, userId });
    open = null;
  }
  if (activity) {
    open ??= { activity, tabId: tab.id, start: now, ref: crypto.randomUUID() };
    open.lastSeen = now;
  }
  if (stopping) {
    await chrome.alarms.clear("sample");
    userId = null;
  }
  await chrome.storage.session.set({ userId, open: open ?? null, pending });
  await badge(userId ? "ON" : "", userId ? "Hentikan pencatatan Prolog" : "Mulai pencatatan Prolog");
  while (pending.length) {
    const response = await fetch(origin + "/api/ingest/extension", {
      method: "POST", credentials: "include", redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pending[0]),
    });
    if (!response.ok) throw new Error("Pengiriman tertunda");
    pending.shift();
    await chrome.storage.session.set({ pending });
  }
}

let queue = Promise.resolve();
function schedule(toggle = false) {
  queue = queue.then(() => sample(toggle)).catch(async () => {
    const { userId } = await chrome.storage.session.get("userId");
    await badge(userId ? "ON!" : "!", "Periksa koneksi dan login Prolog");
  });
}
chrome.action.onClicked.addListener(() => schedule(true));
chrome.tabs.onActivated.addListener(() => schedule());
chrome.tabs.onUpdated.addListener((_, change, tab) => {
  if (tab.active && (change.url || change.status === "complete")) schedule();
});
chrome.windows.onFocusChanged.addListener(() => schedule());
chrome.alarms.onAlarm.addListener(() => schedule());
