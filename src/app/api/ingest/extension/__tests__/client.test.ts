import { expect, it } from "vitest";
import { activityFor, closeInterval } from "../../../../../../extension/activity.mjs";

it("maps only supported active tabs and never forwards the URL or title", () => {
  expect(activityFor("https://zoom.us.example.net/j/42")).toBeNull();
  expect(activityFor("https://meet.google.com/")).toBeNull();
  expect(activityFor("https://docs.google.com/document/d/id/edit")?.platform).toBe("google_docs");
  expect(activityFor("https://docs.google.com/spreadsheets/d/id/edit")?.platform).toBe("google_sheets");
  expect(activityFor("https://meet.google.com/abc-defg-hij")?.platform).toBe("google_meet");
  const activity = activityFor("https://us02.zoom.us/wc/123/join?pwd=private");
  const session = { start: 0, lastSeen: 60000, activity, ref: "ref" };
  expect(closeInterval(session, 12000)).toBeNull();
  expect(closeInterval(session, 3600000)).toEqual({
    platform: "zoom", hostDomain: "us02.zoom.us", titleLabel: "Zoom", externalRef: "ref",
    startedAt: new Date(0).toISOString(), endedAt: new Date(120000).toISOString(),
  });
});
