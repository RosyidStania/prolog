import { describe, expect, it, vi } from "vitest";
import {
  detectMeetingPlatform,
  fetchCalendarActivities,
} from "@/lib/connectors/calendar";
import { ConnectorRateLimitError } from "@/lib/connectors/types";
import { GoogleRelinkRequiredError } from "@/lib/oauth/google";

describe("Google Calendar Metadata Connector (TC-S2-04)", () => {
  it("TC-S2-04: computes timed event duration, handles all-day events without NaN, skips/records cancelled events, and follows nextPageToken", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            nextPageToken: "cal-page-2",
            items: [
              {
                id: "evt-timed-1",
                status: "confirmed",
                summary: "Weekly Standup Magang",
                description: "Confidential agenda text must not be stored",
                htmlLink: "https://calendar.google.com/event?eid=1",
                start: { dateTime: "2026-12-01T09:00:00+07:00" },
                end: { dateTime: "2026-12-01T10:30:00+07:00" },
                attendees: [
                  { email: "a@campus.ac.id", self: true, responseStatus: "accepted" },
                  { email: "b@company.com", responseStatus: "accepted" },
                ],
              },
              {
                id: "evt-allday-1",
                status: "confirmed",
                summary: "Libur Nasional",
                start: { date: "2026-12-02" },
                end: { date: "2026-12-03" },
              },
              {
                id: "evt-cancelled-1",
                status: "cancelled",
                summary: "Rapat Dibatalkan",
                start: { dateTime: "2026-12-01T14:00:00+07:00" },
                end: { dateTime: "2026-12-01T15:00:00+07:00" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                id: "evt-timed-2",
                status: "confirmed",
                summary: "Design Review",
                start: { dateTime: "2026-12-01T15:00:00+07:00" },
                end: { dateTime: "2026-12-01T15:45:00+07:00" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const result = await fetchCalendarActivities({
      accessToken: "ya29.a0CalTestToken",
      sourceConfig: null,
      accountLabel: "kampus@example.com",
      timeMin: "2026-12-01T00:00:00Z",
      timeMax: "2026-12-03T00:00:00Z",
      fetchImpl: fetchMock,
    });

    const firstUrl = String(fetchMock.mock.calls[0]?.[0] ?? "");
    expect(firstUrl).toContain("singleEvents=true");
    expect(firstUrl).toContain("showDeleted=true");
    expect(firstUrl).toContain("orderBy=startTime");
    expect(firstUrl).toContain("/calendars/primary/events");

    expect(result.activities).toHaveLength(3);
    expect(result.removedExternalIds).toEqual(["event:primary:evt-cancelled-1"]);
    expect(result.nextCursor).toBeNull();

    const timed = result.activities.find(
      (a) => a.externalId === "event:primary:evt-timed-1"
    );
    expect(timed?.category).toBe("meeting");
    expect(timed?.source).toBe("calendar");
    expect(timed?.durationMinutes).toBe(90);
    expect(timed?.metadata.is_all_day).toBe(false);
    expect(timed?.metadata.attendee_count).toBe(2);
    expect(JSON.stringify(timed)).not.toContain("Confidential agenda");

    const allDay = result.activities.find(
      (a) => a.externalId === "event:primary:evt-allday-1"
    );
    expect(allDay).toBeDefined();
    expect(Number.isNaN(allDay?.durationMinutes)).toBe(false);
    expect(allDay?.durationMinutes).toBe(0);
    expect(allDay?.metadata.is_all_day).toBe(true);
    expect(Number.isNaN(allDay?.occurredAt.getTime())).toBe(false);

    const page2Event = result.activities.find(
      (a) => a.externalId === "event:primary:evt-timed-2"
    );
    expect(page2Event?.durationMinutes).toBe(45);
  });

  it("throws GoogleRelinkRequiredError on HTTP 401", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Invalid Credentials" } }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      );

    await expect(
      fetchCalendarActivities({
        accessToken: "ya29.a0ExpiredCalToken",
        sourceConfig: null,
        accountLabel: "kampus@example.com",
        fetchImpl: fetchMock,
      })
    ).rejects.toBeInstanceOf(GoogleRelinkRequiredError);
  });

  const okResponse = (items: unknown[]) =>
    new Response(JSON.stringify({ items }), { status: 200 });

  it("routes requests to selected_calendar_ids and skips when calendar_enabled=false", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => okResponse([]));
    await fetchCalendarActivities({
      accessToken: "t",
      accountLabel: "a",
      sourceConfig: { calendar_enabled: true, selected_calendar_ids: ["primary", "team@group.calendar.google.com"] },
      fetchImpl: fetchMock,
    });
    const urls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(urls).toHaveLength(2);
    expect(urls[1]).toContain(encodeURIComponent("team@group.calendar.google.com"));

    const disabled = vi.fn<typeof fetch>();
    const result = await fetchCalendarActivities({
      accessToken: "t",
      accountLabel: "a",
      sourceConfig: { calendar_enabled: false, selected_calendar_ids: ["primary"] },
      fetchImpl: disabled,
    });
    expect(disabled).not.toHaveBeenCalled();
    expect(result.activities).toHaveLength(0);
  });

  it("gives timed events a minimum of 1 minute and keeps 0 only for all-day events", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      okResponse([
        { id: "zero", summary: "Zero", start: { dateTime: "2026-12-01T09:00:00Z" }, end: { dateTime: "2026-12-01T09:00:00Z" } },
        { id: "short", summary: "Short", start: { dateTime: "2026-12-01T09:00:00Z" }, end: { dateTime: "2026-12-01T09:00:20Z" } },
        { id: "day", summary: "Day", start: { date: "2026-12-02" }, end: { date: "2026-12-03" } },
      ])
    );
    const result = await fetchCalendarActivities({
      accessToken: "t",
      accountLabel: "a",
      sourceConfig: null,
      fetchImpl: fetchMock,
    });
    const byId = Object.fromEntries(result.activities.map((a) => [a.externalId, a.durationMinutes]));
    expect(byId["event:primary:zero"]).toBe(1);
    expect(byId["event:primary:short"]).toBe(1);
    expect(byId["event:primary:day"]).toBe(0);
  });

  it("AC-8.2: detects google_meet, zoom, and other platforms, skips self declined events, and never persists raw description or location", async () => {
    expect(detectMeetingPlatform({ location: "Google Meet" })).toBe("google_meet");
    expect(detectMeetingPlatform({ description: "Rapat via Zoom" })).toBe("zoom");
    expect(
      detectMeetingPlatform({
        hangoutLink: "https://meet.google.com/abc-defg-hij",
      })
    ).toBe("google_meet");
    expect(
      detectMeetingPlatform({
        conferenceData: {
          conferenceSolution: { name: "Google Meet" },
          entryPoints: [{ uri: "https://meet.google.com/xyz-uvwx-rst" }],
        },
      })
    ).toBe("google_meet");
    expect(
      detectMeetingPlatform({
        conferenceData: {
          conferenceSolution: { name: "Zoom Meeting" },
          entryPoints: [{ uri: "https://us02web.zoom.us/j/123456" }],
        },
      })
    ).toBe("zoom");
    expect(
      detectMeetingPlatform({
        location: "https://zoom.us/j/123456",
      })
    ).toBe("zoom");
    expect(
      detectMeetingPlatform({
        description: "Join link: https://zoom.us/wc/998877/start",
      })
    ).toBe("zoom");
    expect(
      detectMeetingPlatform({
        location: "Ruang Rapat 3B",
      })
    ).toBe("other");

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "evt-meet",
              status: "confirmed",
              summary: "Standup Sprint",
              description: "Secret Meet notes should never be persisted",
              hangoutLink: "https://meet.google.com/abc-defg-hij",
              conferenceData: {
                conferenceSolution: { name: "Google Meet" },
                entryPoints: [
                  {
                    entryPointType: "video",
                    uri: "https://meet.google.com/abc-defg-hij",
                  },
                ],
              },
              start: { dateTime: "2026-12-05T09:00:00+07:00" },
              end: { dateTime: "2026-12-05T09:30:00+07:00" },
              attendees: [{ self: true, responseStatus: "accepted" }],
            },
            {
              id: "evt-zoom",
              status: "confirmed",
              summary: "Client Architecture Review",
              location: "https://zoom.us/j/123456",
              description: "Zoom passcode 998877 secret description",
              start: { dateTime: "2026-12-05T14:00:00+07:00" },
              end: { dateTime: "2026-12-05T15:00:00+07:00" },
              attendees: [{ self: true, responseStatus: "accepted" }],
            },
            {
              id: "evt-other",
              status: "confirmed",
              summary: "1:1 Offline Mentor",
              location: "Gedung Kampus Lt. 2",
              description: "Private offline notes",
              start: { dateTime: "2026-12-05T16:00:00+07:00" },
              end: { dateTime: "2026-12-05T16:45:00+07:00" },
              attendees: [{ self: true, responseStatus: "tentative" }],
            },
            {
              id: "evt-declined",
              status: "confirmed",
              summary: "Optional Sync Declined",
              hangoutLink: "https://meet.google.com/dec-line-now",
              start: { dateTime: "2026-12-05T11:00:00+07:00" },
              end: { dateTime: "2026-12-05T11:30:00+07:00" },
              attendees: [{ self: true, responseStatus: "declined" }],
            },
            {
              id: "evt-cancelled",
              status: "cancelled",
              start: { dateTime: "2026-12-05T12:00:00+07:00" },
              end: { dateTime: "2026-12-05T12:30:00+07:00" },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const result = await fetchCalendarActivities({
      accessToken: "ya29.calV2",
      sourceConfig: null,
      accountLabel: "student@campus.ac.id",
      fetchImpl: fetchMock,
    });

    const requestedUrl = new URL(String(fetchMock.mock.calls[0]?.[0] ?? ""));
    const fields = requestedUrl.searchParams.get("fields") ?? "";
    expect(fields).toContain("conferenceData");
    expect(fields).toContain("hangoutLink");
    expect(fields).toContain("location");
    expect(fields).toContain("description");
    expect(fields).toContain("attendees(self,responseStatus)");

    expect(result.removedExternalIds).toEqual(["event:primary:evt-cancelled"]);
    expect(result.activities).toHaveLength(3);

    const byId = Object.fromEntries(
      result.activities.map((a) => [a.externalId, a])
    );
    expect(byId["event:primary:evt-declined"]).toBeUndefined();
    expect(byId["event:primary:evt-meet"]?.durationMinutes).toBe(30);
    expect(byId["event:primary:evt-meet"]?.metadata.meeting_platform).toBe(
      "google_meet"
    );
    expect(byId["event:primary:evt-zoom"]?.durationMinutes).toBe(60);
    expect(byId["event:primary:evt-zoom"]?.metadata.meeting_platform).toBe(
      "zoom"
    );
    expect(byId["event:primary:evt-other"]?.durationMinutes).toBe(45);
    expect(byId["event:primary:evt-other"]?.metadata.meeting_platform).toBe(
      "other"
    );

    const serialized = JSON.stringify(result.activities);
    expect(serialized).not.toContain("Secret Meet notes");
    expect(serialized).not.toContain("Zoom passcode 998877");
    expect(serialized).not.toContain("zoom.us/j/123456");
    expect(serialized).not.toContain("Gedung Kampus Lt. 2");
    expect(serialized).not.toContain("Private offline notes");
    for (const act of result.activities) {
      expect(act.metadata).not.toHaveProperty("description");
      expect(act.metadata).not.toHaveProperty("location");
    }

    const rateLimitFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("Rate Limited", {
        status: 429,
        headers: { "retry-after": "9" },
      })
    );
    await expect(
      fetchCalendarActivities({
        accessToken: "ya29.cal429",
        sourceConfig: null,
        accountLabel: "student@campus.ac.id",
        fetchImpl: rateLimitFetch,
      })
    ).rejects.toBeInstanceOf(ConnectorRateLimitError);
  });
});
