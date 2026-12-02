import { redactSensitiveTokens } from "@/lib/crypto";
import { GoogleRelinkRequiredError } from "@/lib/oauth/google";
import {
  ConnectorRateLimitError,
  type ConnectorResult,
  type NormalizedActivity,
} from "./types";

const CALENDAR_EVENTS_ENDPOINT =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const MAX_PAGES = 10;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type RawCalendarEvent = {
  id?: string;
  status?: string;
  summary?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{
    self?: boolean;
    responseStatus?: string;
  }>;
};

type RawCalendarListResponse = {
  items?: RawCalendarEvent[];
  nextPageToken?: string;
  nextSyncToken?: string;
};

function parseAllDayUtcDate(dateStr: string): Date | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export async function fetchCalendarActivities(opts: {
  accessToken: string;
  timeMin?: Date | string | null;
  timeMax?: Date | string | null;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const timeMinIso =
    opts.timeMin instanceof Date
      ? opts.timeMin.toISOString()
      : typeof opts.timeMin === "string" && opts.timeMin.trim()
        ? opts.timeMin.trim()
        : null;
  const timeMaxIso =
    opts.timeMax instanceof Date
      ? opts.timeMax.toISOString()
      : typeof opts.timeMax === "string" && opts.timeMax.trim()
        ? opts.timeMax.trim()
        : null;

  const activities: NormalizedActivity[] = [];
  const removedExternalIds: string[] = [];
  let nextPageToken: string | undefined;
  let nextSyncToken: string | null = null;
  let pages = 0;

  do {
    pages += 1;
    const url = new URL(CALENDAR_EVENTS_ENDPOINT);
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("showDeleted", "true");
    url.searchParams.set("maxResults", "250");
    url.searchParams.set(
      "fields",
      "nextPageToken,nextSyncToken,items(id,status,summary,htmlLink,start,end,attendees(self,responseStatus))"
    );
    if (timeMinIso) url.searchParams.set("timeMin", timeMinIso);
    if (timeMaxIso) url.searchParams.set("timeMax", timeMaxIso);
    if (nextPageToken) url.searchParams.set("pageToken", nextPageToken);

    const response = await fetchImpl(url.toString(), {
      headers: {
        authorization: `Bearer ${opts.accessToken}`,
        accept: "application/json",
      },
    });

    if (response.status === 401) {
      throw new GoogleRelinkRequiredError(
        "Token Google Calendar ditolak atau kedaluwarsa. Perlu taut ulang."
      );
    }

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "5");
      throw new ConnectorRateLimitError(
        "Google Calendar API rate limit tercapai (HTTP 429).",
        429,
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1_000
          : 5_000
      );
    }

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      throw new Error(
        redactSensitiveTokens(
          `Google Calendar API gagal (HTTP ${response.status}): ${bodyText.slice(0, 160)}`
        )
      );
    }

    const payload = (await response.json().catch(() => ({}))) as RawCalendarListResponse;
    const items = Array.isArray(payload.items) ? payload.items : [];

    for (const item of items) {
      if (!item || typeof item.id !== "string" || !item.id) continue;
      const externalId = `event:${item.id}`;

      if (item.status === "cancelled") {
        removedExternalIds.push(externalId);
        continue;
      }

      const selfAttendee = Array.isArray(item.attendees)
        ? item.attendees.find((a) => a?.self)
        : undefined;
      const attendeeCount = Array.isArray(item.attendees)
        ? item.attendees.length
        : 0;

      const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
      let occurredAt: Date | null = null;
      let endedAt: Date | null = null;
      let durationMinutes = 0;

      if (isAllDay && item.start?.date) {
        occurredAt = parseAllDayUtcDate(item.start.date);
        endedAt = item.end?.date ? parseAllDayUtcDate(item.end.date) : null;
        durationMinutes = 0;
      } else if (item.start?.dateTime) {
        const startDt = new Date(item.start.dateTime);
        if (!Number.isNaN(startDt.getTime())) {
          occurredAt = startDt;
        }
        if (item.end?.dateTime) {
          const endDt = new Date(item.end.dateTime);
          if (!Number.isNaN(endDt.getTime()) && occurredAt) {
            endedAt = endDt;
            const diffMin = Math.round(
              (endDt.getTime() - occurredAt.getTime()) / 60_000
            );
            durationMinutes =
              Number.isFinite(diffMin) && diffMin > 0 ? diffMin : 0;
          }
        }
      }

      if (!occurredAt) continue;

      const rawTitle =
        typeof item.summary === "string" && item.summary.trim()
          ? item.summary.trim()
          : "Agenda tanpa judul";

      activities.push({
        source: "calendar",
        category: "meeting",
        externalId,
        title: rawTitle.slice(0, 140),
        summary: isAllDay
          ? "Agenda sepanjang hari"
          : durationMinutes > 0
            ? `Rapat ${durationMinutes} menit`
            : "Agenda Calendar",
        occurredAt,
        endedAt,
        durationMinutes,
        externalUrl: typeof item.htmlLink === "string" ? item.htmlLink : null,
        metadata: {
          kind: "event",
          isAllDay,
          attendeeCount,
          responseStatus: selfAttendee?.responseStatus ?? null,
        },
      });
    }

    nextPageToken = payload.nextPageToken;
    if (payload.nextSyncToken) {
      nextSyncToken = payload.nextSyncToken;
    }
  } while (nextPageToken && pages < MAX_PAGES);

  return {
    activities,
    removedExternalIds,
    nextCursor: nextSyncToken,
  };
}
