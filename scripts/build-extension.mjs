import { mkdir, copyFile, writeFile } from "node:fs/promises";
const url = new URL(process.argv[2] || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000");
if (!(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
  throw new Error("Gunakan HTTPS atau localhost.");
}
const output = "build/prolog-extension";
await mkdir(output, { recursive: true });
for (const name of ["worker.mjs", "activity.mjs"]) {
  await copyFile("extension/" + name, output + "/" + name);
}
await writeFile(output + "/origin.mjs", "export const origin = " + JSON.stringify(url.origin) + ";\n");
await writeFile(output + "/manifest.json", JSON.stringify({
  manifest_version: 3, name: "Prolog • Waktu aktif", version: "2.1.0",
  minimum_chrome_version: "120",
  description: "Klik untuk mulai atau berhenti mencatat waktu aktif Meet, Zoom, Docs, dan Sheets ke Prolog.",
  action: { default_title: "Mulai pencatatan Prolog" },
  permissions: ["alarms", "storage"],
  host_permissions: [url.origin + "/*", "https://meet.google.com/*", "https://*.zoom.us/*", "https://docs.google.com/*"],
  background: { service_worker: "worker.mjs", type: "module" },
}, null, 2));
console.log(output, url.origin);
