import { describe, expect, it, vi } from "vitest";
import { fetchCalendarActivities } from "@/lib/connectors/calendar";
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
            nextSyncToken: "cal-sync-tok-99",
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
      timeMin: "2026-12-01T00:00:00Z",
      timeMax: "2026-12-03T00:00:00Z",
      fetchImpl: fetchMock,
    });

    const firstUrl = String(fetchMock.mock.calls[0]?.[0] ?? "");
    expect(firstUrl).toContain("singleEvents=true");
    expect(firstUrl).toContain("showDeleted=true");

    expect(result.activities).toHaveLength(3);
    expect(result.removedExternalIds).toEqual(["event:evt-cancelled-1"]);
    expect(result.nextCursor).toBe("cal-sync-tok-99");

    const timed = result.activities.find(
      (a) => a.externalId === "event:evt-timed-1"
    );
    expect(timed?.category).toBe("meeting");
    expect(timed?.source).toBe("calendar");
    expect(timed?.durationMinutes).toBe(90);
    expect(timed?.metadata.isAllDay).toBe(false);
    expect(timed?.metadata.attendeeCount).toBe(2);
    expect(JSON.stringify(timed)).not.toContain("Confidential agenda");

    const allDay = result.activities.find(
      (a) => a.externalId === "event:evt-allday-1"
    );
    expect(allDay).toBeDefined();
    expect(Number.isNaN(allDay?.durationMinutes)).toBe(false);
    expect(allDay?.durationMinutes).toBe(0);
    expect(allDay?.metadata.isAllDay).toBe(true);
    expect(Number.isNaN(allDay?.occurredAt.getTime())).toBe(false);

    const page2Event = result.activities.find(
      (a) => a.externalId === "event:evt-timed-2"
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
        fetchImpl: fetchMock,
      })
    ).rejects.toBeInstanceOf(GoogleRelinkRequiredError);
  });
});
