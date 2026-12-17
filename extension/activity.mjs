// Only map permitted host/path pairs. Never store the location or tab title.
export function activityFor(raw) {
  if (!raw?.startsWith("https://")) return null;
  const { hostname: hostDomain, pathname } = new URL(raw);
  if (hostDomain === "meet.google.com" && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}($|\/)/i.test(pathname)) {
    return { hostDomain, platform: "google_meet", titleLabel: "Google Meet" };
  }
  if (/^(?:[a-z0-9-]+\.)*zoom\.us$/.test(hostDomain) && /^\/(j|my|wc)\/.+/.test(pathname)) {
    return { hostDomain, platform: "zoom", titleLabel: "Zoom" };
  }
  if (hostDomain === "docs.google.com" && /^\/(document|spreadsheets)\/(u\/\d+\/)?d\/[^/]+/.test(pathname)) {
    return pathname.startsWith("/document/")
      ? { hostDomain, platform: "google_docs", titleLabel: "Google Docs" }
      : { hostDomain, platform: "google_sheets", titleLabel: "Google Sheets" };
  }
  return null;
}

export function closeInterval(open, timestamp) {
  if (!open) return null;
  const end = Math.min(timestamp, open.lastSeen + 60000);
  if (end - open.start < 30000) return null;
  return {
    ...open.activity,
    startedAt: new Date(open.start).toISOString(),
    endedAt: new Date(end).toISOString(),
    externalRef: open.ref,
  };
}
