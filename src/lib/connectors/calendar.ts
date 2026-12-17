import type { GoogleSourceConfig } from "@/db/schema";
import { redactSensitiveTokens } from "@/lib/crypto";
import { GoogleRelinkRequiredError } from "@/lib/oauth/google";
import {
  ConnectorRateLimitError,
  type CalendarRawMetadata,
  type ConnectorResult,
  type MeetingPlatform,
  type NormalizedActivity,
} from "./types";

const CALENDAR_ENDPOINT = "https://www.googleapis.com/calendar/v3/calendars";
const CALENDAR_EVENT_FIELDS =
  "nextPageToken,items(id,status,summary,description,location,hangoutLink,conferenceData,htmlLink,start,end,attendees(self,responseStatus))";
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GOOGLE_MEET_URI_RE = /meet\.google\.com\/[a-z-]+/i;
const ZOOM_URI_RE = /zoom\.us\/(j|my|wc)\//i;

export type RawCalendarEventAttendee = {
  self?: boolean;
  responseStatus?: string;
};

export type RawCalendarConferenceData = {
  conferenceSolution?: {
    name?: string | null;
  } | null;
  entryPoints?: Array<{
    entryPointType?: string | null;
    uri?: string | null;
  }> | null;
};

export type RawCalendarEvent = {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  hangoutLink?: string;
  conferenceData?: RawCalendarConferenceData | null;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: RawCalendarEventAttendee[];
};

type RawCalendarListResponse = {
  items?: RawCalendarEvent[];
  nextPageToken?: string;
};

/**
 * Infers the meeting platform (`google_meet`, `zoom`, or `other`) from calendar event
 * conference metadata and meeting links without persisting raw location or description text.
 */
export function detectMeetingPlatform(event: RawCalendarEvent): MeetingPlatform {
  const solutionName = event.conferenceData?.conferenceSolution?.name ?? "";
  if (/google\s*meet/i.test(solutionName)) return "google_meet";
  if (/zoom/i.test(solutionName)) return "zoom";

  const entryUris = (event.conferenceData?.entryPoints ?? [])
    .map((ep) => ep?.uri)
    .filter((uri): uri is string => typeof uri === "string" && uri.length > 0);
  const structuredLinks = [event.hangoutLink, ...entryUris].filter(
    (val): val is string => typeof val === "string" && val.length > 0
  );

  if (structuredLinks.some((uri) => GOOGLE_MEET_URI_RE.test(uri))) {
    return "google_meet";
  }
  if (structuredLinks.some((uri) => ZOOM_URI_RE.test(uri))) {
    return "zoom";
  }

  const textFields = [event.location, event.description].filter(
    (val): val is string => typeof val === "string" && val.length > 0
  );
  if (textFields.some((val) => GOOGLE_MEET_URI_RE.test(val))) {
    return "google_meet";
  }
  if (textFields.some((val) => ZOOM_URI_RE.test(val))) {
    return "zoom";
  }

  return "other";
}

function isSelfDeclined(event: RawCalendarEvent): boolean {
  if (!Array.isArray(event.attendees)) return false;
  return event.attendees.some(
    (attendee) =>
      attendee &&
      typeof attendee === "object" &&
      attendee.self === true &&
      attendee.responseStatus === "declined"
  );
}

function parseAllDayUtcDate(date: string): Date | null {
  if (!ISO_DATE_RE.test(date)) return null;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date
    ? value
    : null;
}

function normalizeCalendarEvent(
  item: RawCalendarEvent,
  eventId: string,
  externalId: string,
  calendarId: string,
  accountLabel: string
): NormalizedActivity | null {
  const startDate = item.start?.dateTime ? undefined : item.start?.date;
  const isAllDay = Boolean(startDate);
  let occurredAt: Date | null;
  let endedAt: Date | null = null;
  let durationMinutes = 0;

  if (startDate) {
    occurredAt = parseAllDayUtcDate(startDate);
    endedAt = item.end?.date ? parseAllDayUtcDate(item.end.date) : null;
  } else {
    if (!item.start?.dateTime || !item.end?.dateTime) return null;
    occurredAt = new Date(item.start.dateTime);
    endedAt = new Date(item.end.dateTime);
    const span = endedAt.getTime() - occurredAt.getTime();
    if (!Number.isFinite(span) || span < 0) return null;
    durationMinutes = Math.max(1, Math.round(span / 60_000));
  }

  if (!occurredAt) return null;
  const title = typeof item.summary === "string" && item.summary.trim()
    ? item.summary.trim()
    : "Agenda tanpa judul";
  const externalUrl = typeof item.htmlLink === "string" ? item.htmlLink : null;
  const meetingPlatform = detectMeetingPlatform(item);
  const metadata: CalendarRawMetadata = {
    calendar_id: calendarId,
    event_id: eventId,
    is_all_day: isAllDay,
    meeting_platform: meetingPlatform,
    ...(externalUrl ? { html_link: externalUrl } : {}),
    attendee_count: Array.isArray(item.attendees) ? item.attendees.length : 0,
    account_label: accountLabel,
    ...(startDate ? { start_date: startDate } : {}),
  };

  return {
    source: "calendar",
    category: "meeting",
    externalId,
    title: title.slice(0, 140),
    summary: isAllDay ? "Agenda sepanjang hari" : `Rapat ${durationMinutes} menit`,
    occurredAt,
    endedAt,
    durationMinutes,
    externalUrl,
    metadata,
  };
}

export async function fetchCalendarActivities(opts: {
  accessToken: string;
  sourceConfig: Pick<GoogleSourceConfig, "calendar_enabled" | "selected_calendar_ids"> | null;
  accountLabel: string;
  timeMin?: Date | string | null;
  timeMax?: Date | string | null;
  fetchImpl?: typeof fetch;
}): Promise<ConnectorResult> {
  const activities: NormalizedActivity[] = [];
  const removedExternalIds: string[] = [];
  // This query uses orderBy and time bounds, which Google forbids with syncToken.
  const result = { activities, removedExternalIds, nextCursor: null };
  if (opts.sourceConfig?.calendar_enabled === false) return result;
  const calendarIds = new Set(
    (opts.sourceConfig?.selected_calendar_ids ?? ["primary"])
      .map((id) => id.trim())
      .filter(Boolean)
  );
  const fetchImpl = opts.fetchImpl ?? fetch;

  for (const calendarId of calendarIds) {
    const url = new URL(`${CALENDAR_ENDPOINT}/${encodeURIComponent(calendarId)}/events`);
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("orderBy", "startTime");
    url.searchParams.set("showDeleted", "true");
    url.searchParams.set("maxResults", "250");
    url.searchParams.set("fields", CALENDAR_EVENT_FIELDS);
    if (opts.timeMin) url.searchParams.set("timeMin", new Date(opts.timeMin).toISOString());
    if (opts.timeMax) url.searchParams.set("timeMax", new Date(opts.timeMax).toISOString());
    const seenPageTokens = new Set<string>();

    do {
      const response = await fetchImpl(url.toString(), {
        cache: "no-store",
        redirect: "error",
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
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 5_000
        );
      }
      if (!response.ok) {
        const detail = redactSensitiveTokens(await response.text().catch(() => ""));
        throw new Error(`Google Calendar API gagal (HTTP ${response.status}): ${detail.slice(0, 160)}`);
      }

      const payload = (await response.json().catch(() => null)) as RawCalendarListResponse | null;
      if (
        !payload || typeof payload !== "object" || Array.isArray(payload) ||
        (payload.items !== undefined && !Array.isArray(payload.items)) ||
        (payload.nextPageToken !== undefined && typeof payload.nextPageToken !== "string")
      ) {
        throw new Error("Respons Google Calendar tidak valid.");
      }

      for (const item of payload.items ?? []) {
        if (!item || typeof item.id !== "string" || !item.id) continue;
        const externalId = `event:${encodeURIComponent(calendarId)}:${item.id}`;
        if (item.status === "cancelled") {
          removedExternalIds.push(externalId);
        } else if (!isSelfDeclined(item)) {
          const activity = normalizeCalendarEvent(item, item.id, externalId, calendarId, opts.accountLabel);
          if (activity) activities.push(activity);
        }
      }

      const token = payload.nextPageToken;
      if (!token) break;
      if (seenPageTokens.has(token)) throw new Error("Pagination Google Calendar berulang.");
      seenPageTokens.add(token);
      url.searchParams.set("pageToken", token);
    } while (true);
  }

  return result;
}
