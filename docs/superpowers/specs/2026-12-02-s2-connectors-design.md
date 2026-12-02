# Sprint 2 — Tahap 2A: Metadata-Only Connectors (GitHub, Calendar, Drive)

## Goals (`TC-S2-01` .. `TC-S2-05`)
1. **Shared Connector Contract (`src/lib/connectors/types.ts`)**:
   - `NormalizedActivity`, `ConnectorResult`, `ConnectorRateLimitError` aligned with `activities` & `sync_states` schema.
2. **GitHub Metadata Connector (`src/lib/connectors/github.ts`)**:
   - Reads strictly from `allowedRepos` (`TC-S1-11`).
   - Truncates commit messages to `<= 140` chars (first line), strips `files[].patch` / diffs / issue bodies (`TC-S2-01`).
   - Separates PR vs Issue via `pull_request` key and follows `Link` header pagination (`TC-S2-02`).
   - Handles HTTP `403`/`429` with `X-RateLimit-Remaining: 0` & `X-RateLimit-Reset` / `Retry-After` backoff and safe redacted error reporting (`TC-S2-03`).
3. **Google Calendar Connector (`src/lib/connectors/calendar.ts`)**:
   - Uses `events.list` (`singleEvents=true`, `showDeleted=true`).
   - Computes duration for timed events, handles all-day events (`date` without `dateTime`) without `NaN`, and skips/records `status=cancelled` in `removedExternalIds` (`TC-S2-04`).
4. **Google Drive Metadata Connector (`src/lib/connectors/drive.ts`)**:
   - Uses `changes.list` with strict `fields` projection (`id,name,mimeType,modifiedTime,webViewLink,trashed`).
   - Never calls file content download endpoints; follows `nextPageToken` and returns/persists `newStartPageToken` to `sync_states.cursor_token` (`TC-S2-05`).

## Non-Goals
- Sync runner orchestrator, overlap lock, 5-min cursor overlap, `POST /api/sync` rate limit, and `POST /api/cron/sync` (Tahap 2B).
- Daily Drafts UI & manual input (Tahap 2C).
