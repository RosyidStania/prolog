# Prolog v2.0 Zero-Cost Multi-Platform Connectors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand Prolog from 3 v1 activity sources to 6 zero-developer-cost core platforms (GitHub + Deployments fallback, Google Docs/Sheets `revisions.list`, Google Meet/Zoom via Calendar, Vercel, Supabase, Jira Cloud) across 6 activity categories while preserving the exact 8 PostgreSQL tables, AES-256-GCM encryption, and Calm Dashboard UX.

**Architecture:** Widen the existing PostgreSQL `CHECK` constraints and TypeScript unions via one Drizzle migration (`0003`) without adding tables, centralize single-use rotating refresh-token locking (`SELECT ... FOR UPDATE`) in `src/lib/oauth/token-manager.ts`, implement pure `fetch`-injected connectors (`vercel.ts`, `supabase.ts`, `jira.ts`) alongside upgraded `drive.ts` / `calendar.ts` / `github.ts`, and propagate the 6 categories and specific platform badges through `duration-estimator.ts`, `draft-materializer.ts`, `orchestrator.ts`, `/reports` + ExcelJS, `/drafts/today`, `/summary/weekly`, `/onboarding`, and `/settings/internship`. Note codebase alignment: the app uses `src/app/(workspace)/` (not `(app)/`), Next.js 16 `src/proxy.ts` (not `middleware.ts`), and `drizzle-orm/node-postgres` (`pg`).

**Tech Stack:** Next.js 16.4.6 (App Router, Turbopack, TypeScript Strict), React 19, Drizzle ORM (`pg` + Supavisor `:6543`), Supabase Auth (`@supabase/ssr`), Zod v4, ExcelJS, Recharts, Lucide React, Tailwind CSS v4 (`.studio-theme`), Vitest.

**Spec:** `docs/brd-v2.md`, `docs/prd-v2.md`, `docs/architecture-v2.md`

## Global Constraints

- **Exact 8 PostgreSQL Tables:** Keep `users`, `internships`, `linked_accounts`, `sync_states`, `activities`, `draft_entries`, `wellbeing_signals`, and `reports` only; never add new tables.
- **Zero-Cost & Zero Paid Plan Dependencies ($0 Developer):** Every core connector must work on user free tiers (`@gmail.com` personal, Zoom Basic via Calendar, Vercel Hobby, Supabase Free, Jira Cloud Free) and Google OAuth Testing mode (`<= 100` test users). Never depend on Google Meet REST API v2, Zoom Reports API, Vercel Outbound Webhooks/Compliance Drains, Supabase Platform Audit Logs, or Jira Server/Data Center.
- **Zero Web Scraping:** Never add Playwright/Puppeteer/headless scraping or cookie scraping to `src/` runtime dependencies or connectors.
- **100% Metadata-Only & AES-256-GCM (7 Encrypted Columns):** Never fetch or persist GitHub `files[].patch`/diffs, Google Docs/Sheets file contents or cell values, Vercel environment variable values, Supabase table row data, Jira long descriptions/comments, audio/transcripts, or `gmail.*` scopes. Encrypt `linked_accounts.{access_token,refresh_token}`, `activities.title`, `draft_entries.{title,summary,impact_note}`, and `reports.title` with AES-256-GCM (`v1:<iv>:<tag>:<cipher>`).
- **Serverless Free-Tier Resilience:** Maintain `pg_cron` batch `LIMIT 5`, 60-minute atomic sync locks (`locked_until`), 5-minute cursor overlap, pagination caps, and `429 Retry-After` backoff.
- **UI, Accessibility & Anti-Slop:** Preserve `.studio-theme` dark/light `>= 4.5:1` WCAG 2.2 AA contrast verified by `src/lib/__tests__/a11y-contrast.test.ts`, `tabular-nums`, `min-h-[44px]` touch targets, `type=` on every `<button>`, `alt=` on every `<img>`, zero `text-red-`/`bg-red-`, zero AI/LLM, zero gamification/streaks/penalties, and zero em-dashes (`—`) in new UI copy.
- **Test Environment Note:** DB-backed Vitest suites read `DATABASE_URL` / `TEST_DATABASE_URL`; load `.env` or pass `DATABASE_URL` and `TOKEN_ENCRYPTION_KEY` when running integration tests.

## Review Focus

- **Concurrent Atlassian 3LO single-use rotating `refresh_token` race:** If `pg_cron` and manual sync refresh the same Jira account concurrently, `token-manager.ts` must serialize inside `db.transaction` with `SELECT ... FOR UPDATE`, re-read `expires_at` after acquiring the lock, and return the already-rotated `access_token` without re-sending the invalidated `refresh_token` (pinned in Task 2).
- **Drive `revisions.list` teammate-only edits vs coalesced empty revisions:** For Docs/Sheets files with revisions, strictly filter `lastModifyingUser?.me === true`; when revisions exist only from teammates (`me !== true`), emit `0` activities (never fall back to `file.modifiedTime` and credit teammate work), falling back to `file.modifiedTime` only when `revisions.list` is empty (`[]`) due to Google coalescing or for non-Docs/Sheets binary files, while capping revision API calls per sync (pinned in Task 4).
- **Supabase Free `INACTIVE` paused project & 24-hour DDL log window:** A paused (`INACTIVE`) Free project must be skipped gracefully and recorded as an informative non-fatal note in `sync_states.error_message` without setting `linked_accounts.status = 'needs_relink'`; DDL log queries must stay strictly within `< 24` hours and store command metadata only, never table row data (pinned in Task 5 & Task 7).
- **Vercel env variable secret leakage & `redactSecrets()` coverage:** Vercel `/v3/events` handling for `env-variable-add` / `env-variable-update` must discard secret values/payloads completely and never place secret values in `title` or `raw_metadata`; `redactSecrets()` must mask Vercel tokens, Supabase `sbp_*`, Atlassian/Zoom JWTs (`eyJ...`), and `Bearer` headers (pinned in Task 1 & Task 5).
- **Backward compatibility of saved `exportTemplate`, Recharts/sr-only table, and `/dev/tokens` WCAG contrast:** Existing users with saved v1 `exportTemplate` JSONB, `manual` drafts, and `.studio-theme` light/dark contrast assertions in `a11y-contrast.test.ts` must continue passing without breaking existing tests or UI layout (pinned in Task 8 & Task 9).

---

### Task 1: Schema Enums, Drizzle Migration (`0003`), Source Config Validators, & `crypto.ts` Redaction v2

**Files:**
- Modify: `src/db/schema.ts:17-63,165,185-193,229-236,287-295,343-351`
- Modify: `src/types/contracts.ts:1-65`
- Create: `src/lib/validators/source-config.ts`
- Modify: `src/lib/crypto.ts:137-149`
- Generate: `drizzle/0003_*.sql` (via `npm run db:generate`)
- Modify: `src/db/__tests__/schema.test.ts:154-183`
- Modify: `src/db/__tests__/migration-sql.test.ts:8-45`
- Modify: `src/lib/__tests__/crypto.test.ts:86-113`

**Interfaces:**
- Produces in `src/db/schema.ts`:
  - `export type OAuthProvider = "github" | "google" | "vercel" | "supabase" | "jira" | "zoom";`
  - `export type SyncSource = "github" | "calendar" | "drive" | "vercel" | "supabase" | "jira";`
  - `export type ActivitySource = "github" | "calendar" | "drive" | "vercel" | "supabase" | "jira" | "zoom" | "extension" | "manual";`
  - `export type ActivityCategory = "coding" | "meeting" | "document" | "deployment" | "planning" | "manual";`
  - `export type VercelSourceConfig = { selected_vercel_project_ids: string[]; team_id?: string | null; include_setup_events: boolean };`
  - `export type SupabaseSourceConfig = { selected_supabase_project_refs: string[]; include_ddl_logs: boolean };`
  - `export type JiraSourceConfig = { selected_jira_cloud_ids: string[]; selected_jira_project_keys: string[]; include_worklogs: boolean; accessible_resources?: Array<{ cloud_id: string; name: string; url: string }> };`
  - `export type ProviderSourceConfig = GoogleSourceConfig | VercelSourceConfig | SupabaseSourceConfig | JiraSourceConfig;`
  - Update `linkedAccounts.sourceConfig` type to `ProviderSourceConfig | null` and update all 6 `CHECK` constraints (`linked_accounts_provider_check`, `sync_states_source_check`, `activities_source_check`, `activities_category_check`, `draft_entries_source_check`, `draft_entries_category_check`).
- Produces in `src/lib/validators/source-config.ts`:
  - `export const googleSourceConfigSchema`, `vercelSourceConfigSchema`, `supabaseSourceConfigSchema`, `jiraSourceConfigSchema`
  - `export const patchLinkedAccountConfigSchema` (discriminated by `provider: "google" | "vercel" | "supabase" | "jira"`)
  - `export function normalizeProviderSourceConfig(provider: OAuthProvider, raw: unknown): ProviderSourceConfig | null`
- Produces in `src/lib/crypto.ts`:
  - Extended `redactSensitiveTokens(input: string): string` (also masks `sbp_[A-Za-z0-9_]+`, `vcp_[A-Za-z0-9_]+`, `eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+`, and `Bearer\s+\S+`).

- [ ] **Step 1: Write failing tests for v2 token redaction, source-config validator, and v2 DB enums**

  Add assertions to `src/lib/__tests__/crypto.test.ts`:
  - Test `"redacts Supabase PAT (sbp_), Vercel token, Atlassian/Zoom JWT (eyJ...), and Bearer tokens"` asserting `redactSecrets(...)` replaces `sbp_secret123`, `vcp_secret456`, and `eyJhbGci...` without leaking raw substrings.
  Update `src/db/__tests__/schema.test.ts` `TC-S0-03`:
  - Test all 9 valid `activities.source` values (`github`, `calendar`, `drive`, `vercel`, `supabase`, `jira`, `zoom`, `extension`, `manual`) and all 6 valid `activities.category` values (`coding`, `meeting`, `document`, `deployment`, `planning`, `manual`), while still rejecting `gmail` and invalid categories.

- [ ] **Step 2: Run tests to verify they fail**

  Run: `npx vitest run src/lib/__tests__/crypto.test.ts src/db/__tests__/schema.test.ts`
  Expected: FAIL (`sbp_` / JWT patterns not masked yet; DB `CHECK` constraint rejects `vercel`/`supabase`/`jira`/`deployment`/`planning`).

- [ ] **Step 3: Implement `schema.ts`, `contracts.ts`, `source-config.ts`, `crypto.ts`, and generate Drizzle migration `0003`**

  1. Update types & `CHECK` constraints in `src/db/schema.ts` and re-export new config types in `src/types/contracts.ts` (`LinkedAccountDTO.sourceConfig: ProviderSourceConfig | null`).
  2. Create `src/lib/validators/source-config.ts` with Zod schemas matching `architecture-v2.md` §4.2 (`google`, `vercel`, `supabase`, `jira`).
  3. Update `redactSensitiveTokens` in `src/lib/crypto.ts` with `[REDACTED_SUPABASE_TOKEN]`, `[REDACTED_VERCEL_TOKEN]`, and `[REDACTED_JWT]` patterns.
  4. Run `npm run db:generate` to generate `drizzle/0003_*.sql` updating the 6 `CHECK` constraints (verify the generated SQL drops old constraints and adds the new constraints cleanly, without adding or dropping any table) and ensure `src/db/__tests__/migration-sql.test.ts` checks for the updated constraints.

- [ ] **Step 4: Run tests and migration check to verify they pass**

  Run: `npx vitest run src/lib/__tests__/crypto.test.ts src/db/__tests__/migration-sql.test.ts src/db/__tests__/schema.test.ts`
  Expected: PASS (with DB unit/migration assertions green; if `DATABASE_URL` is configured locally, `schema.test.ts` also passes against PostgreSQL).

- [ ] **Step 5: Commit**

  ```bash
  git add src/db/schema.ts src/types/contracts.ts src/lib/validators/source-config.ts src/lib/crypto.ts drizzle/ src/db/__tests__/schema.test.ts src/db/__tests__/migration-sql.test.ts src/lib/__tests__/crypto.test.ts
  git commit -m "feat(v2): expand 8-table schema enums, source config validators, and secret redaction"
  ```

---

### Task 2: Atomic Rotating Token Manager (`token-manager.ts`) & OAuth Helpers (`vercel`, `supabase`, `jira`)

**Files:**
- Create: `src/lib/oauth/token-manager.ts`
- Create: `src/lib/oauth/vercel.ts`
- Create: `src/lib/oauth/supabase.ts`
- Create: `src/lib/oauth/jira.ts`
- Test: `src/lib/oauth/__tests__/token-manager.test.ts`
- Test: `src/lib/oauth/__tests__/v2-providers.test.ts`

**Interfaces:**
- Produces in `src/lib/oauth/token-manager.ts`:
  - `export class TokenNeedsRelinkError extends Error { readonly status = 401; readonly provider: OAuthProvider; }`
  - `export interface RefreshTokenResult { accessToken: string; refreshToken?: string | null; expiresAt: Date | null; }`
  - `export async function getValidAccessToken(opts: { linkedAccountId: string; userId: string; provider: OAuthProvider; db?: ReturnType<typeof getDb>; nowMs?: number; refreshBufferMs?: number; refreshFn?: (refreshToken: string) => Promise<RefreshTokenResult>; }): Promise<string>`
  - Must use `db.transaction(async (tx) => ...)` with `tx.execute(sql\`SELECT ... FROM linked_accounts WHERE id = ... AND user_id = ... FOR UPDATE\`)` (or Drizzle `.for("update")`), re-check `expires_at > now + buffer` inside the transaction lock, encrypt updated `access_token` + rotating `refresh_token`, and mark `status = "needs_relink"` on `invalid_grant` / `401` (comparing encrypted `refreshToken` guard so stale failures never overwrite newer rotations).
- Produces in `src/lib/oauth/vercel.ts`:
  - `VercelOAuthConfigError`, `buildVercelAuthorizeUrl`, `exchangeVercelCode`, `fetchVercelUser`, `upsertVercelLinkedAccount`, `getValidVercelAccessToken` (supports both OAuth token and non-expiring PAT where `refreshToken === null` and `expiresAt === null`).
- Produces in `src/lib/oauth/supabase.ts`:
  - `SupabaseOAuthConfigError`, `buildSupabaseAuthorizeUrl`, `exchangeSupabaseCode`, `fetchSupabaseOrganizations` (for label/providerUserId), `upsertSupabaseLinkedAccount`, `getValidSupabaseAccessToken` (uses `getValidAccessToken` when OAuth refresh token exists, or decrypts PAT when `refreshToken === null && expiresAt === null`).
- Produces in `src/lib/oauth/jira.ts`:
  - `JiraOAuthConfigError`, `JIRA_DEFAULT_SCOPES` (`["read:jira-work", "read:jira-user", "offline_access"]`), `buildJiraAuthorizeUrl` (points to `https://auth.atlassian.com/authorize`, `audience=api.atlassian.com`, `prompt=consent`), `exchangeJiraCode` (`https://auth.atlassian.com/oauth/token`), `fetchJiraAccessibleResources` (`GET https://api.atlassian.com/oauth/token/accessible-resources`), `fetchJiraMyself` (`GET https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/myself`), `upsertJiraLinkedAccount`, `getValidJiraAccessToken` (delegates to `getValidAccessToken` with Atlassian rotating refresh call).

- [ ] **Step 1: Write failing unit & concurrency tests**

  1. Create `src/lib/oauth/__tests__/token-manager.test.ts`:
     - Review Focus test `"serializes concurrent Jira rotating refresh token calls via FOR UPDATE so refresh endpoint is invoked once"`: simulate two concurrent `Promise.all([getValidAccessToken(...), getValidAccessToken(...)])` calls against an expired Jira account (`refresh_token = "rt_single_use_1"`), assert `refreshFn` runs at most once, the DB holds the newly rotated `refresh_token` (`"rt_single_use_2"`), and both callers receive `"at_fresh_2"`.
     - Test `invalid_grant` / `401` marks `linked_accounts.status = "needs_relink"` and throws `TokenNeedsRelinkError` with redacted message, while `503` / `429` leaves `status = "connected"`.
  2. Create `src/lib/oauth/__tests__/v2-providers.test.ts`:
     - Verify `buildJiraAuthorizeUrl` includes `audience=api.atlassian.com`, `offline_access`, `read:jira-work`, `read:jira-user`, and `prompt=consent`.
     - Verify `buildSupabaseAuthorizeUrl` and `buildVercelAuthorizeUrl` build valid authorize URLs with `state` and `redirect_uri`, and fail with `503` config error when client IDs are absent.
     - Verify `exchangeJiraCode` + `fetchJiraAccessibleResources` + `upsertJiraLinkedAccount` encrypt tokens AES-256-GCM and populate `sourceConfig.accessible_resources` + `selected_jira_cloud_ids`.

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/lib/oauth/__tests__/token-manager.test.ts src/lib/oauth/__tests__/v2-providers.test.ts`
  Expected: FAIL (`Cannot find module '@/lib/oauth/token-manager'`).

- [ ] **Step 3: Implement `token-manager.ts`, `vercel.ts`, `supabase.ts`, and `jira.ts`**

  Implement `getValidAccessToken` with Drizzle `db.transaction` + `.for("update")`, and implement the 3 provider OAuth modules following the exact error/encryption patterns of `src/lib/oauth/google.ts`. Ensure `getValidJiraAccessToken`, `getValidSupabaseAccessToken`, and `getValidVercelAccessToken` redact all error strings via `redactSensitiveTokens()`.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/lib/oauth/__tests__/token-manager.test.ts src/lib/oauth/__tests__/v2-providers.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/oauth/token-manager.ts src/lib/oauth/vercel.ts src/lib/oauth/supabase.ts src/lib/oauth/jira.ts src/lib/oauth/__tests__/token-manager.test.ts src/lib/oauth/__tests__/v2-providers.test.ts
  git commit -m "feat(v2): add atomic rotating token manager and Vercel/Supabase/Jira OAuth helpers"
  ```

---

### Task 3: OAuth Route Handlers, PAT Token Connect, Resource Discovery, & Provider Config API

**Files:**
- Create: `src/app/api/oauth/vercel/{start,connect,callback}/route.ts`
- Create: `src/app/api/oauth/supabase/{start,connect,callback}/route.ts`
- Create: `src/app/api/oauth/jira/{start,connect,callback}/route.ts`
- Create: `src/app/api/linked-accounts/token/route.ts` (encrypted PAT connection for Vercel & Supabase)
- Create: `src/app/api/providers/vercel/resources/route.ts` (`GET /v9/projects` -> project list)
- Create: `src/app/api/providers/supabase/resources/route.ts` (`GET /v1/projects` -> `{ ref, name, status, isPaused }[]`)
- Create: `src/app/api/providers/jira/resources/route.ts` (`GET /rest/api/3/project/search` per stored `cloudId`)
- Modify: `src/app/api/linked-accounts/route.ts` (update `PATCH` to accept `patchLinkedAccountConfigSchema` across `google`, `vercel`, `supabase`, `jira`, keeping legacy flat Google body backward-compatible if sent by existing clients/tests!)
- Modify: `src/app/api/linked-accounts/[provider]/route.ts` (expand `VALID_PROVIDERS` to `github`, `google`, `vercel`, `supabase`, `jira`, `zoom`)
- Modify: `.env.example` (document `VERCEL_CLIENT_ID/SECRET`, `SUPABASE_OAUTH_CLIENT_ID/SECRET`, `JIRA_CLIENT_ID/SECRET`)
- Test: `src/app/api/oauth/__tests__/v2-oauth-routes.test.ts`
- Test: `src/app/api/internship/__tests__/v2-linked-accounts.test.ts`

**Interfaces:**
- Produces HTTP routes:
  - `GET /api/oauth/{vercel,supabase,jira}/start` & `GET /api/oauth/{vercel,supabase,jira}/connect` (CSRF `HttpOnly` state cookie bound to `userId`)
  - `GET /api/oauth/{vercel,supabase,jira}/callback` (verifies `state` via `verifyOAuthState`, redirects with `?vercel=connected`, `?supabase=connected`, `?jira=connected`)
  - `POST /api/linked-accounts/token`: `{ provider: "vercel" | "supabase", token: string, accountLabel?: string, teamId?: string | null }` -> validates token against `/v2/user` (Vercel) or `/v1/projects` (Supabase), encrypts via `encryptToken`, upserts `linked_accounts` + `sync_states`.
  - `GET /api/providers/{vercel,supabase,jira}/resources?accountId=<uuid>` -> returns selectable projects/sites using `requireAuthUser()` + `eq(linkedAccounts.userId, user.id)`.
  - `PATCH /api/linked-accounts` -> accepts both `{ provider, accountId, sourceConfig }` (via `patchLinkedAccountConfigSchema`) AND legacy Google `{ accountId, calendarEnabled, selectedCalendarIds, driveEnabled, selectedDriveFolderIds }`, calls `ensureSyncStatesForUser`.

- [ ] **Step 1: Write failing route handler tests**

  1. Create `src/app/api/oauth/__tests__/v2-oauth-routes.test.ts`:
     - Verify unauthenticated requests to `/api/oauth/{vercel,supabase,jira}/start` return `401`.
     - Verify CSRF `state` mismatch and cross-user state cookie reuse return `403`.
     - Verify valid callback exchanges code (mock `fetch`), encrypts tokens at rest, creates `sync_states` row, and redirects cleanly.
  2. Create `src/app/api/internship/__tests__/v2-linked-accounts.test.ts`:
     - Verify `POST /api/linked-accounts/token` validates and encrypts a Supabase PAT (`sbp_...`) and Vercel token, rejects invalid/401 tokens with `400`/`401` (redacted), and never returns plaintext tokens.
     - Verify `PATCH /api/linked-accounts` updates `vercel`, `supabase`, `jira`, and `google` `sourceConfig` cleanly and persists across `GET /api/linked-accounts`.
     - Verify `DELETE /api/linked-accounts/jira` and `DELETE /api/linked-accounts/vercel` delete only the authenticated user's account.

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/app/api/oauth/__tests__/v2-oauth-routes.test.ts src/app/api/internship/__tests__/v2-linked-accounts.test.ts`
  Expected: FAIL (routes do not exist yet).

- [ ] **Step 3: Implement OAuth routes, PAT connect route, resource discovery routes, `linked-accounts` updates, and `.env.example`**

  Mirror the CSRF state cookie pattern from `src/app/api/oauth/google/{start,connect,callback}/route.ts`, ensure `connect/route.ts` re-exports `GET` from `../start/route`, validate all inputs with Zod, enforce `getRequestAuthUser(request)` + `eq(table.userId, user.id)`, and keep legacy Google `PATCH /api/linked-accounts` payload working so existing `onboarding-allowlist.test.ts` stays green.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/app/api/oauth/__tests__/v2-oauth-routes.test.ts src/app/api/internship/__tests__/v2-linked-accounts.test.ts src/app/api/internship/__tests__/onboarding-allowlist.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/app/api/oauth/vercel/ src/app/api/oauth/supabase/ src/app/api/oauth/jira/ src/app/api/linked-accounts/ src/app/api/providers/ .env.example src/app/api/oauth/__tests__/v2-oauth-routes.test.ts src/app/api/internship/__tests__/v2-linked-accounts.test.ts
  git commit -m "feat(v2): add Vercel, Supabase, Jira OAuth/PAT routes and resource discovery APIs"
  ```

---

### Task 4: Upgrade `DriveConnector` v2 (`revisions.list`), `CalendarConnector` v2 (Meet/Zoom + RSVP), & `GitHubConnector` Deployments Fallback

**Files:**
- Modify: `src/lib/connectors/types.ts`
- Modify: `src/lib/connectors/drive.ts`
- Modify: `src/lib/connectors/calendar.ts`
- Modify: `src/lib/connectors/github.ts`
- Modify: `src/lib/connectors/__tests__/drive.test.ts`
- Modify: `src/lib/connectors/__tests__/calendar.test.ts`
- Modify: `src/lib/connectors/__tests__/github.test.ts`

**Interfaces:**
- Produces in `src/lib/connectors/types.ts`:
  - `export type ConnectorSource = "github" | "calendar" | "drive" | "vercel" | "supabase" | "jira";`
  - `export type ConnectorCategory = "coding" | "meeting" | "document" | "deployment" | "planning";`
  - `export type MeetingPlatform = "google_meet" | "zoom" | "other";`
  - `export type DriveDocKind = "google_docs" | "google_sheets" | "other";`
  - Optional `skippedPausedProjects?: Array<{ projectRef: string; name: string }>` and `rateLimitedNotice?: string | null` on `ConnectorResult`.
- Produces in `src/lib/connectors/calendar.ts`:
  - `export function detectMeetingPlatform(event: RawCalendarEvent): MeetingPlatform` (`"google_meet"` for `conferenceSolution.name` matching `google meet` or URI matching `/meet\.google\.com\/[a-z-]+/i`; `"zoom"` for `zoom` or `/zoom\.us\/(j|my|wc)\//i`; else `"other"`).
  - Skip any event where `status === "cancelled"` (pushed to `removedExternalIds`) OR `attendees?.some((a) => a.self === true && a.responseStatus === "declined")` (ignored/skipped, and if previously synced can also be ignored cleanly).
  - `fields` query param includes `conferenceData,hangoutLink,location,description,attendees(self,responseStatus)` (never store `description` or `location` text in `metadata`).
- Produces in `src/lib/connectors/drive.ts`:
  - Update `DRIVE_CHANGES_FIELDS` to include `parents` on `file(...)`.
  - Accept optional `selectedDriveFolderIds?: readonly string[]`, `sinceIso?: string | null` (5-min cursor overlap floor), `accountLabel?: string`, `maxRevisionFileCalls?: number` (default `30`).
  - For non-removed files matching folder filter (if `selectedDriveFolderIds` is non-empty) whose `mimeType` is `"application/vnd.google-apps.document"` (`google_docs`) or `"application/vnd.google-apps.spreadsheet"` (`google_sheets`), call `GET /drive/v3/files/{fileId}/revisions?pageSize=200&fields=nextPageToken,revisions(id,modifiedTime,lastModifyingUser(displayName,emailAddress,me))`.
  - Filter revisions strictly by `rev.lastModifyingUser?.me === true` and `modifiedTime >= sinceIso` (when `sinceIso` provided), emitting one `NormalizedActivity` per matching revision (`externalId = "drive:" + fileId + ":rev:" + rev.id`, `metadata = { kind: "revision", file_id: fileId, mime_type, doc_kind, revision_id: rev.id, web_view_link, parents, account_label }`).
  - If `revisions` array from Drive API is empty (`[]`, coalesced) or binary non-Docs/Sheets file, emit fallback activity from `file.modifiedTime` (`externalId = "drive:" + fileId`). If `revisions` is non-empty and ZERO revisions have `me === true` (teammate-only edits), emit ZERO activities for that file.
- Produces in `src/lib/connectors/github.ts`:
  - Optional `includeDeploymentsFallback?: boolean` on `fetchGitHubActivities(opts)`: when `true`, fetches `GET /repos/{owner}/{repo}/deployments?per_page=20` (+ latest status via `/deployments/{id}/statuses?per_page=1`), emitting `source = "github"`, `category = "deployment"`, `externalId = "deploy:" + repo + ":" + deploy.id`, `metadata.kind = "deployment"`, `metadata.unit_key = repo.toLowerCase()` (preserving zero `patch`/diff).

- [ ] **Step 1: Write failing connector tests in `drive.test.ts`, `calendar.test.ts`, and `github.test.ts`**

  1. In `src/lib/connectors/__tests__/drive.test.ts`:
     - Add `AC-8.1` test: Google Sheets with 2 teammate revisions (`me: false` at `10:00`, `10:15`) and 2 student revisions (`me: true` at `13:00`, `13:20`) -> only the 2 `me: true` revisions are returned (`doc_kind: "google_sheets"`), zero file-content download URLs (`/export`, `alt=media`) called.
     - Add Review Focus test: Docs file where `revisions.list` returns 2 teammate revisions (`me: false`) and 0 `me: true` revisions -> emits `0` activities (does NOT fall back to `file.modifiedTime`); whereas a Docs file returning `revisions: []` (coalesced) falls back to `file.modifiedTime`.
     - Update existing `TC-S2-05` test mock in `drive.test.ts` so its Docs/Sheets files either return `revisions` mocks or keep assertions aligned with v2 `metadata` (`file_id`, `mime_type`, `doc_kind`).
  2. In `src/lib/connectors/__tests__/calendar.test.ts`:
     - Add `AC-8.2` test: detects `google_meet` (from `hangoutLink` / `conferenceData`), `zoom` (from `zoom.us/j/123456` in `location` or `description` or `conferenceData`), and `other`, skips event with `attendees: [{ self: true, responseStatus: "declined" }]`, and asserts raw `description`/`location` text is never stored in `metadata`.
  3. In `src/lib/connectors/__tests__/github.test.ts`:
     - Add test for `includeDeploymentsFallback: true` extracting `GET /repos/{owner}/{repo}/deployments` as `category: "deployment"`, `metadata.kind: "deployment"`.

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/lib/connectors/__tests__/drive.test.ts src/lib/connectors/__tests__/calendar.test.ts src/lib/connectors/__tests__/github.test.ts`
  Expected: FAIL on new v2 assertions.

- [ ] **Step 3: Implement `types.ts`, `drive.ts`, `calendar.ts`, and `github.ts` upgrades**

  Implement the v2 extensions in all 4 files cleanly, ensuring `401` throws `GoogleRelinkRequiredError` / `GitHubRelinkRequiredError`, `429` throws `ConnectorRateLimitError` with `retry-after`, and forbidden fields (`description`, `location`, `patch`, `content`) are never added to `metadata`.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/lib/connectors/__tests__/drive.test.ts src/lib/connectors/__tests__/calendar.test.ts src/lib/connectors/__tests__/github.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/connectors/types.ts src/lib/connectors/drive.ts src/lib/connectors/calendar.ts src/lib/connectors/github.ts src/lib/connectors/__tests__/drive.test.ts src/lib/connectors/__tests__/calendar.test.ts src/lib/connectors/__tests__/github.test.ts
  git commit -m "feat(v2): upgrade Drive revisions.list, Calendar Meet/Zoom enrichment, and GitHub deployments fallback"
  ```

---

### Task 5: `VercelConnector` & `SupabaseConnector` (`FR-17`, `FR-18`)

**Files:**
- Create: `src/lib/connectors/vercel.ts`
- Create: `src/lib/connectors/supabase.ts`
- Test: `src/lib/connectors/__tests__/vercel.test.ts`
- Test: `src/lib/connectors/__tests__/supabase.test.ts`

**Interfaces:**
- Produces in `src/lib/connectors/vercel.ts`:
  - `export const ALLOWED_VERCEL_SETUP_EVENT_TYPES = new Set(["project-created", "domain-add", "domain-delete", "env-variable-add", "env-variable-update", "env-variable-delete", "deployment"]);`
  - `export function computeVercelDeploymentDurationMinutes(createdAtMs: number, readyAtMs: number | null | undefined): { durationMinutes: number; isEstimated: boolean }` -> when `readyAtMs` valid and `>= createdAtMs`, returns `Math.max(5, Math.min(60, Math.round((readyAtMs - createdAtMs) / 60_000)))` with `isEstimated: false`; otherwise `15` with `isEstimated: true`.
  - `export async function fetchVercelActivities(opts: { accessToken: string; sourceConfig?: VercelSourceConfig | null; accountLabel: string; sinceMs?: number; fetchImpl?: typeof fetch; }): Promise<ConnectorResult>`
    - Calls `GET https://api.vercel.com/v6/deployments?since={sinceMs}&limit=50` (plus `&teamId=...` and project filtering against `selected_vercel_project_ids[]`).
    - When `include_setup_events !== false`, calls `GET https://api.vercel.com/v3/events?since={sinceMs}&limit=100` filtering only `ALLOWED_VERCEL_SETUP_EVENT_TYPES` and explicitly stripping any env value fields (`value`, `envValue`, `secret`) before building `title` and `raw_metadata` (`{ kind: "deployment" | "setup_event", project_id, project_name, unit_key: "vercel:" + project_id, target, state, event_type, url, account_label }`).
    - Throws `TokenNeedsRelinkError` on HTTP `401`/`403` invalid token and `ConnectorRateLimitError` on `429`.
- Produces in `src/lib/connectors/supabase.ts`:
  - `export async function fetchSupabaseActivities(opts: { accessToken: string; sourceConfig?: SupabaseSourceConfig | null; accountLabel: string; sinceIso?: string | null; nowMs?: number; fetchImpl?: typeof fetch; }): Promise<ConnectorResult>`
    - Calls `GET https://api.supabase.com/v1/projects`. Filters by `selected_supabase_project_refs[]` (if non-empty).
    - For each selected project whose status is `"INACTIVE"` / `"PAUSED"` (case-insensitive `status.includes("INACTIVE") || status.includes("PAUSED")`): pushes `{ projectRef, name }` to `skippedPausedProjects` and skips API calls for that project **without** throwing an error or triggering `needs_relink`.
    - For active projects:
      1. `GET /v1/projects/{ref}/database/migrations` -> filters migrations newer than `sinceIso` (or by timestamp parsed from migration `version` `YYYYMMDDHHMMSS` / `inserted_at`).
      2. `GET /v1/projects/{ref}/functions` -> filters Edge Functions with `updated_at >= sinceIso`.
      3. When `include_ddl_logs !== false`: queries `GET /v1/projects/{ref}/analytics/endpoints/logs.all` with `iso_timestamp_start` clamped to `Math.max(sinceMs, nowMs - 24 * 60 * 60_000)` (`< 24h` window) and SQL filtering `CREATE`, `ALTER`, `DROP`, `POLICY` (`ddl_command` only, capped to 80 chars summary, zero table row data).
    - Maps all activities to `source = "supabase"`, `category = "deployment"`, `metadata.unit_key = "supabase:" + project.id`.

- [ ] **Step 1: Write failing tests in `vercel.test.ts` and `supabase.test.ts`**

  1. Create `src/lib/connectors/__tests__/vercel.test.ts`:
     - `AC-8.3`: mocks `/v3/events` containing an `env-variable-update` event with `{ payload: { key: "API_URL", value: "sk_live_SUPER_SECRET" }, projectId: "prj_1" }` and `/v6/deployments` containing a 2-minute `READY` production deploy (`ready - createdAt = 120_000` -> clamped to `5` min, `is_duration_estimated: false`). Asserts `category === "deployment"`, `source === "vercel"`, `metadata.unit_key === "vercel:prj_1"`, and `JSON.stringify(result)` NEVER contains `"sk_live_SUPER_SECRET"`.
     - Asserts `401` throws `TokenNeedsRelinkError` and `429` throws `ConnectorRateLimitError`.
  2. Create `src/lib/connectors/__tests__/supabase.test.ts`:
     - `AC-8.4` + Review Focus test: mocks `/v1/projects` returning `proj-aktif` (`ACTIVE_HEALTHY`) and `proj-idle` (`INACTIVE`), mocks `/migrations`, `/functions`, and `/analytics/endpoints/logs.all` for `proj-aktif` (with a `CREATE TABLE` DDL log and a `SELECT * FROM secret_rows` log). Asserts `proj-idle` is skipped gracefully in `result.skippedPausedProjects` with zero HTTP errors, `SELECT` non-DDL logs are ignored, `< 24h` start bound is enforced on log endpoint URL, and `category === "deployment"` / `source === "supabase"`.

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/lib/connectors/__tests__/vercel.test.ts src/lib/connectors/__tests__/supabase.test.ts`
  Expected: FAIL (`Cannot find module '@/lib/connectors/vercel'`).

- [ ] **Step 3: Implement `src/lib/connectors/vercel.ts` and `src/lib/connectors/supabase.ts`**

  Implement both connectors with `fetchImpl` injection, strict `redirect: "error"`, `cache: "no-store"`, secret-safe redaction, and the exact clamping/DDL filtering verified by the tests.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/lib/connectors/__tests__/vercel.test.ts src/lib/connectors/__tests__/supabase.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/connectors/vercel.ts src/lib/connectors/supabase.ts src/lib/connectors/__tests__/vercel.test.ts src/lib/connectors/__tests__/supabase.test.ts
  git commit -m "feat(v2): implement metadata-only Vercel and Supabase connectors"
  ```

---

### Task 6: `JiraConnector` (`FR-19`: Two-Step JQL + Changelog + Worklog + `429 Retry-After`)

**Files:**
- Create: `src/lib/connectors/jira.ts`
- Test: `src/lib/connectors/__tests__/jira.test.ts`

**Interfaces:**
- Produces in `src/lib/connectors/jira.ts`:
  - `export const MAX_JIRA_ISSUES_PER_CYCLE = 20;`
  - `export async function fetchJiraActivities(opts: { accessToken: string; sourceConfig: JiraSourceConfig | null; accountLabel: string; sinceIso?: string | null; nowMs?: number; fetchImpl?: typeof fetch; }): Promise<ConnectorResult>`
    - Iterates `selected_jira_cloud_ids[]` (fallback to `accessible_resources.map(r => r.cloud_id)`).
    - Resolves `currentUserAccountId` via `GET https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/myself`.
    - **Step 1 (Search):** `POST https://api.atlassian.com/ex/jira/{cloudId}/rest/api/3/search/jql` with body `{ jql, fields: ["summary","status","issuetype","project","updated"], maxResults: 50 }` (strictly **no** `expand` parameter). Filters `selected_jira_project_keys[]` when non-empty.
    - **Step 2 (Per-issue, cap 20 issues):**
      - `GET .../rest/api/3/issue/{issueKey}/changelog?maxResults=50` -> keeps `status` field transitions where `history.author?.accountId === currentUserAccountId` and `created >= sinceIso`.
      - When `include_worklogs !== false`: `GET .../rest/api/3/issue/{issueKey}/worklog` -> keeps worklogs where `worklog.author?.accountId === currentUserAccountId` and `started >= sinceIso`, setting `durationMinutes = Math.max(1, Math.round(timeSpentSeconds / 60))` and `metadata.kind = "worklog"`.
    - Never reads or stores `fields.description` or `comment` bodies; truncates `summary` to `<= 140` chars.
    - **429 Guard:** If `429` occurs mid-issue loop, reads `Retry-After` header; if any earlier issues already produced activities/timestamps in this cycle, preserves safe cursor (`lastProcessedIso` or throws `ConnectorRateLimitError` cleanly when zero progress was made on initial search) and throws `ConnectorRateLimitError` so backoff handles it safely.
    - `source = "jira"`, `category = "planning"`, `metadata.unit_key = "jira:" + cloudId + ":" + issueKey`.

- [ ] **Step 1: Write failing tests in `src/lib/connectors/__tests__/jira.test.ts`**

  Test cases:
  1. `AC-8.5`: mocks `/myself` (`acc-self`), `POST /search/jql`, `GET /issue/PROJ-12/changelog` (1 self status transition `To Do -> In Progress` + 1 teammate transition `acc-other`), and `GET /issue/PROJ-12/worklog` (`timeSpentSeconds: 2700` -> `45` min). Asserts `/search/jql` request body has NO `expand`, teammate transitions are filtered out, worklog emits `durationMinutes: 45`, `category: "planning"`, `source: "jira"`, and `unit_key: "jira:cloud-1:PROJ-12"`.
  2. Asserts `MAX_JIRA_ISSUES_PER_CYCLE` caps per-issue fetches at 20 even when `/search/jql` returns 30 issues.
  3. Asserts HTTP `429` with `Retry-After: 12` throws `ConnectorRateLimitError` with `retryAfterMs === 12000` (and `401` throws `TokenNeedsRelinkError`).

- [ ] **Step 2: Run test to verify RED**

  Run: `npx vitest run src/lib/connectors/__tests__/jira.test.ts`
  Expected: FAIL (`Cannot find module '@/lib/connectors/jira'`).

- [ ] **Step 3: Implement `src/lib/connectors/jira.ts`**

  Implement two-step JQL search + changelog + worklog fetching, strict `author.accountId` filtering, and `429` / `401` handling.

- [ ] **Step 4: Run test to verify GREEN**

  Run: `npx vitest run src/lib/connectors/__tests__/jira.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/connectors/jira.ts src/lib/connectors/__tests__/jira.test.ts
  git commit -m "feat(v2): implement Jira Cloud two-step JQL, changelog, and worklog connector"
  ```

---

### Task 7: Duration Estimator, Draft Materializer, Sync Orchestrator, & Sync Routes for 6 Core Sources

**Files:**
- Modify: `src/lib/sync/duration-estimator.ts`
- Modify: `src/lib/sync/draft-materializer.ts`
- Modify: `src/lib/sync/orchestrator.ts`
- Modify: `src/app/api/sync/route.ts:16-22`
- Modify: `src/lib/sync/__tests__/duration-estimator.test.ts`
- Modify: `src/lib/sync/__tests__/draft-materializer.test.ts`
- Modify: `src/lib/sync/__tests__/orchestrator-routes.test.ts`
- Modify: `src/lib/wellbeing/__tests__/density-signal.test.ts`

**Interfaces:**
- Updated in `src/lib/sync/duration-estimator.ts`:
  - `resolveActivityUnitKey(activity)`:
    - `github` -> `github:${unit_key|repo}`
    - `drive` -> `drive:${file_id}`
    - `vercel` -> `vercel:${project_id}` (or `unit_key`)
    - `supabase` -> `supabase:${project_ref}` (or `unit_key`)
    - `jira` -> `jira:${cloud_id}:${issue_key}` (or `unit_key`)
    - `calendar` / `zoom` / `extension` / `manual` -> `${source}:${externalId}`
  - Clustering & explicit duration resolution:
    - Explicit (non-clustered, `isDurationEstimated: false`): `calendar`, `manual`, `zoom`, `extension`, `jira` when `rawMetadata?.kind === "worklog"`, `vercel` when `rawMetadata?.kind === "deployment" && rawMetadata?.is_duration_estimated === false`, and `github` stays clustered EXCEPT GitHub `deployments` fallback if `durationMinutes > 0 && !isDurationEstimated`? Wait: per `brd-v2.md` §6.2 & `prd-v2.md` §4 (`Epic 3`), GitHub / Drive / Vercel setup / Supabase / Jira changelog-only use Opsi 3b (`isDurationEstimated = true`); Calendar / Manual / Jira Worklog / Vercel deploy with `ready` use explicit duration (`isDurationEstimated = false`).
    - Special Jira rule (`FR-19` / `AC-8.5`): If a `(workDate, jira:<cloud_id>:<issue_key>)` bucket contains BOTH changelog events and worklog events on the same local `workDate`, use the summed worklog explicit `durationMinutes` with `isDurationEstimated = false` (do not double-count changelog Opsi 3b on top of explicit worklog!). If only changelog events exist on that date, compute Opsi 3b cluster duration (`isDurationEstimated = true`).
- Updated in `src/lib/sync/draft-materializer.ts`:
  - Aggregatable sources in `"aggregated"` mode: `"github"`, `"drive"`, `"vercel"`, `"supabase"`, `"jira"`.
  - Add `buildAggregatedDraftCopy` branches for `vercel`, `supabase`, `jira`, and `drive` (`google_docs` / `google_sheets` labels) and `calendar` (`Google Meet` / `Zoom` labels).
- Updated in `src/lib/sync/orchestrator.ts`:
  - `ensureSyncStatesForUser`: inserts `sync_states` rows for `vercel` -> `"vercel"`, `supabase` -> `"supabase"`, `jira` -> `"jira"` (alongside `github` and `google`).
  - `fetchCandidateTargets` cron ordering: prioritize `supabase` source or accounts with `lastSyncedAt` older/null (`ORDER BY CASE WHEN sync_states.source = 'supabase' AND (sync_states.last_synced_at IS NULL OR sync_states.last_synced_at < NOW() - INTERVAL '12 hours') THEN 0 ELSE 1 END, sync_states.last_synced_at ASC NULLS FIRST`) so `< 24h` Supabase DDL logs are never dropped.
  - `executeSourceConnector`: dispatches `vercel`, `supabase`, `jira`; passes `selected_drive_folder_ids`, `sinceIso`, `accountLabel` to `fetchDriveActivities`; passes `includeDeploymentsFallback: !hasConnectedVercelAccount` to `fetchGitHubActivities`.
  - `processLockedSyncTarget`: preserves `act.isDurationEstimated` from connector/estimator (using `Boolean(act.metadata?.is_duration_estimated ?? (act.source === "github" || act.source === "drive" || act.source === "supabase"))`); handles `TokenNeedsRelinkError` inside `isRelinkError()`; if `connectorResult.skippedPausedProjects?.length` > 0, stores `"Proyek terjeda (>7 hari idle) — dilewati: ..."` in `syncStates.errorMessage` while keeping `syncStates.status = "idle"` and `linkedAccounts.status = "connected"`.
- Updated in `src/app/api/sync/route.ts`:
  - `syncRequestSchema.sources`: `z.array(z.enum(["github", "calendar", "drive", "vercel", "supabase", "jira"])).min(1).default(["github", "calendar", "drive", "vercel", "supabase", "jira"])`.

- [ ] **Step 1: Write failing tests across `duration-estimator`, `draft-materializer`, `orchestrator-routes`, and `density-signal`**

  1. `duration-estimator.test.ts`:
     - `AC-8.1`: 2 Drive revisions (`13:00`, `13:20`) on same `file_id` -> `35` minutes, `isDurationEstimated: true`.
     - `AC-8.5`: Jira `PROJ-12` with changelog + `45m` worklog on same date -> `45` minutes, `isDurationEstimated: false`; Jira `PROJ-13` changelog-only (`09:00`, `09:20`) -> `35` minutes, `isDurationEstimated: true`.
     - Vercel deploy (`is_duration_estimated: false`, `5m`) + setup event on same project -> preserves explicit `5m` for deploy and clusters setup events via Opsi 3b.
  2. `draft-materializer.test.ts`:
     - Verify aggregating `vercel`, `supabase`, `jira` activities by `(source, unit_key)` produces Indonesian copy and preserves `isDurationEstimated = false` when Jira worklog or Vercel deploy is non-estimated.
  3. `orchestrator-routes.test.ts`:
     - Verify `ensureSyncStatesForUser` & `POST /api/sync` handle `vercel`, `supabase`, `jira`; verify paused Supabase project sets informative `sync_states.error_message` without marking `needs_relink`; verify `TokenNeedsRelinkError` marks `needs_relink`.
  4. `density-signal.test.ts`:
     - Verify `evaluateDailyDensitySignal` includes `deployment` and `planning` activities in `daily_duration_exceeded`, `short_break_gaps`, `after_hours_activity`, and `weekend_activity`.

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/lib/sync/__tests__/duration-estimator.test.ts src/lib/sync/__tests__/draft-materializer.test.ts src/lib/sync/__tests__/orchestrator-routes.test.ts src/lib/wellbeing/__tests__/density-signal.test.ts`
  Expected: FAIL on v2 source/unit-key/materialization assertions.

- [ ] **Step 3: Implement updates in `duration-estimator.ts`, `draft-materializer.ts`, `orchestrator.ts`, and `src/app/api/sync/route.ts`**

  Apply the exact unit key resolvers, Jira worklog-over-changelog precedence, copy builders, cron priority ordering, `skippedPausedProjects` handling, and sync endpoint enum expansion.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/lib/sync/__tests__/duration-estimator.test.ts src/lib/sync/__tests__/draft-materializer.test.ts src/lib/sync/__tests__/orchestrator-routes.test.ts src/lib/wellbeing/__tests__/density-signal.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/sync/duration-estimator.ts src/lib/sync/draft-materializer.ts src/lib/sync/orchestrator.ts src/app/api/sync/route.ts src/lib/sync/__tests__/duration-estimator.test.ts src/lib/sync/__tests__/draft-materializer.test.ts src/lib/sync/__tests__/orchestrator-routes.test.ts src/lib/wellbeing/__tests__/density-signal.test.ts
  git commit -m "feat(v2): wire Vercel, Supabase, Jira, and Google v2 connectors into estimator, materializer, and sync orchestrator"
  ```

---

### Task 8: Design Tokens (`/dev/tokens`), Provider Icons, Label Mappers, & Reports/Excel Export (`V2-S3`)

**Files:**
- Modify: `src/app/globals.css:54-60,158-165,204-210,277-288,366-377`
- Modify: `src/app/dev/tokens/page.tsx`
- Modify: `src/lib/__tests__/a11y-contrast.test.ts`
- Modify: `src/components/provider-icons.tsx`
- Modify: `src/lib/reports/template.ts:243-299`
- Modify: `src/components/reports/logbook-entry-parts.tsx:16-35,68-110`
- Modify: `src/lib/reports/service.ts` (propagate `platformLabel` / `rawMetadata` subtype into `LogbookEntryRow`)
- Modify: `src/app/(workspace)/reports/page.tsx:15-30`
- Modify: `src/app/api/reports/export/route.ts:24-25`
- Modify: `src/components/reports/reports-client.tsx:1458-1520`
- Modify: `src/lib/reports/__tests__/reports.test.ts`
- Modify: `src/lib/export/__tests__/excel-export.test.ts`

**Interfaces:**
- Produces in `src/app/globals.css`:
  - Chart CSS tokens across `:root`, dark, `.studio-theme`, and `:root[data-theme="light"] .studio-theme`: `--chart-vercel`, `--chart-supabase`, `--chart-jira` (plus `--badge-violet-*` / `--badge-amber-*` or neutral/emerald/sky semantic pairs with `>= 4.5:1` contrast in both Light and Dark).
- Produces in `src/components/provider-icons.tsx`:
  - `VercelIcon`, `SupabaseIcon`, `JiraIcon`, `GoogleMeetIcon`, `ZoomIcon` (clean inline SVG icons with `aria-hidden="true"`).
- Produces in `src/lib/reports/template.ts`:
  - `CATEGORY_DISPLAY`: adds `deployment: "Deployment"`, `planning: "Perencanaan"`.
  - `SOURCE_DISPLAY`: adds `vercel: "Vercel"`, `supabase: "Supabase"`, `jira: "Jira"`, `zoom: "Zoom"`, `extension: "Extension"`.
  - `export function resolvePlatformDisplayLabel(source: ActivitySource, rawMetadata?: Record<string, unknown> | null): string` -> maps `drive` + `doc_kind: "google_docs"` -> `"Google Docs"`, `"google_sheets"` -> `"Google Sheets"`, `calendar` + `meeting_platform: "google_meet"` -> `"Google Meet"`, `"zoom"` -> `"Zoom"`, `github` + `kind: "deployment"` -> `"GitHub Deploy"`, otherwise `SOURCE_DISPLAY[source]`.
  - Optional `platformLabels?: string[]` on `LogbookEntryRow` used by `SYSTEM_RESOLVER_MAP` `{{sumber}}` and `EntrySourcePills` (so Excel `{{sumber}}` outputs `"Google Docs"`, `"Google Sheets"`, `"Google Meet"`, `"Zoom"`, `"Vercel"`, `"Supabase"`, `"Jira"` as specified in `prd-v2.md` §4 `Epic 6`).

- [ ] **Step 1: Write failing tests in `a11y-contrast.test.ts`, `reports.test.ts`, and `excel-export.test.ts`**

  1. In `src/lib/__tests__/a11y-contrast.test.ts`: assert any newly added badge pairs in `.studio-theme` dark & light pass `>= 4.5:1`.
  2. In `src/lib/export/__tests__/excel-export.test.ts`: verify `buildInternshipLogbookWorkbook` + `resolveTemplateCellValue` render `"Deployment"`, `"Perencanaan"`, `"Google Docs"`, `"Google Sheets"`, `"Google Meet"`, `"Zoom"`, `"Vercel"`, `"Supabase"`, `"Jira"` cleanly via `{{kategori}}` and `{{sumber}}`.
  3. In `src/lib/reports/__tests__/reports.test.ts`: verify `getReportsScreenDataForUser` filters by `category: "deployment"`, `category: "planning"`, and `source: "vercel" | "supabase" | "jira"`, and align the pre-existing `describeTemplateVariable` assertion at line 408 (`"Info Header: NIM Mahasiswa"` matching `template.ts`).

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/lib/__tests__/a11y-contrast.test.ts src/lib/export/__tests__/excel-export.test.ts src/lib/reports/__tests__/reports.test.ts`
  Expected: FAIL on missing v2 display labels and filter enum values.

- [ ] **Step 3: Implement CSS tokens, `/dev/tokens`, provider icons, label mappers, and `/reports` + `/api/reports/export` updates**

  Update `globals.css`, `src/app/dev/tokens/page.tsx`, `provider-icons.tsx`, `template.ts`, `logbook-entry-parts.tsx`, `reports/service.ts`, `reports/page.tsx`, `reports/export/route.ts`, and `reports-client.tsx` (dropdown filters for all 6 categories & sources + dynamic provider name in account filter label).

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/lib/__tests__/a11y-contrast.test.ts src/lib/export/__tests__/excel-export.test.ts src/lib/reports/__tests__/reports.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/app/globals.css src/app/dev/tokens/page.tsx src/components/provider-icons.tsx src/lib/reports/template.ts src/lib/reports/service.ts src/components/reports/logbook-entry-parts.tsx src/components/reports/reports-client.tsx "src/app/(workspace)/reports/page.tsx" src/app/api/reports/export/route.ts src/lib/__tests__/a11y-contrast.test.ts src/lib/export/__tests__/excel-export.test.ts src/lib/reports/__tests__/reports.test.ts
  git commit -m "feat(v2): add 6-category tokens, platform badges, and DataTable/Excel support"
  ```

---

### Task 9: Drafts Today (`/drafts/today`), Manual Modal, Weekly Summary (`/summary/weekly`), & AppShell

**Files:**
- Modify: `src/lib/drafts/service.ts:125,555-655,882-892` (plus `platformLabel` on `RichDraftEntryDTO` & `setupReadiness` multi-provider counts + `pausedSupabaseNotices`)
- Modify: `src/actions/drafts.ts:193-219`
- Modify: `src/components/drafts/draft-card.tsx`
- Modify: `src/components/drafts/drafts-today-client.tsx`
- Modify: `src/components/drafts/manual-activity-dialog.tsx`
- Modify: `src/lib/wellbeing/weekly-summary.ts`
- Modify: `src/components/summary/weekly-timeline-chart.tsx`
- Modify: `src/components/summary/weekly-summary-client.tsx`
- Modify: `src/components/app-shell.tsx`
- Modify: `src/lib/studio/commands.ts`
- Modify: `src/lib/drafts/__tests__/drafts-service.test.ts`
- Modify: `src/lib/wellbeing/__tests__/weekly-summary.test.ts`
- Modify: `src/components/summary/__tests__/weekly-timeline-chart.test.ts`

**Interfaces:**
- Updated in `src/lib/drafts/service.ts`:
  - `createManualActivitySchema.category`: `z.enum(["coding", "meeting", "document", "deployment", "planning", "manual"]).optional()`.
  - `RichDraftEntryDTO`: adds `platformLabel: string` (derived via `resolvePlatformDisplayLabel`) and `platformKind?: string | null`.
  - `DraftSetupReadiness`: adds `vercelConnectedCount`, `supabaseConnectedCount`, `jiraConnectedCount`, `hasAnyConnectedIntegration`, `isSyncReady`.
  - `DraftsDayData`: adds `pausedSupabaseNotices: Array<{ accountLabel: string; message: string }>`.
- Updated in `src/lib/wellbeing/weekly-summary.ts`:
  - `WeeklyTimelineDay` adds `vercelMinutes`, `supabaseMinutes`, `jiraMinutes`, `vercelHours`, `supabaseHours`, `jiraHours` (and `DAILY_SOURCE_BUCKETS` expands to 6 core sources: `github`, `calendar`, `drive`, `vercel`, `supabase`, `jira`, `manual`).
- Updated in `src/components/drafts/draft-card.tsx` & `drafts-today-client.tsx`:
  - `CATEGORY_ORDER`: all 6 categories (`coding`, `meeting`, `document`, `deployment`, `planning`, `manual` -> `"Coding"`, `"Rapat"`, `"Dokumen"`, `"Deployment"`, `"Perencanaan"`, `"Manual"`).
  - `DraftCard` displays `draft.platformLabel` (`Google Docs`, `Google Sheets`, `Google Meet`, `Zoom`, `Vercel`, `Supabase`, `Jira`, `GitHub`, `GitHub Deploy`, `Manual`), hides `"Estimasi"` when `isDurationEstimated === false` (e.g. Jira Worklog, Calendar, Vercel Deploy), and uses `lucide-react` icons (`Rocket`/`Database`/`Kanban`).
- Updated in `src/components/app-shell.tsx`, `drafts-today-client.tsx`, `weekly-summary-client.tsx`, `studio/commands.ts`:
  - Sync triggers send `sources: ["github", "calendar", "drive", "vercel", "supabase", "jira"]`.
  - `AppShell` displays human-readable provider names for all 6 providers in the Bell popover.

- [ ] **Step 1: Write failing tests in `drafts-service.test.ts`, `weekly-summary.test.ts`, and `weekly-timeline-chart.test.ts`**

  1. `drafts-service.test.ts`: test creating manual activity with `category: "deployment"` and `category: "planning"`, and test `getDraftsDayDataForUser` deriving `platformLabel` (`Google Docs`, `Google Sheets`, `Google Meet`, `Zoom`, `Vercel`, `Supabase`, `Jira`) and `setupReadiness` when only Jira/Vercel/Supabase is connected (updating any inline `DraftsDayData` / `RichDraftEntryDTO` test fixtures with the new fields).
  2. `weekly-summary.test.ts`: test `getPeriodSummaryForUser` across `"daily"` and `"weekly"` periods accumulating `vercelMinutes`, `supabaseMinutes`, and `jiraMinutes` separately from `manualMinutes`, keeping total accurate and excluding `dismissed` (and align the pre-existing `allTimeSummary` `toEqual` assertion at line 212 to include `latestActivePeriodStart: "2026-11-30"`).
  3. `weekly-timeline-chart.test.ts`: export `SOURCE_SERIES` from `src/components/summary/weekly-timeline-chart.tsx` and assert it exposes all 6 core sources + manual (`githubMinutes`, `calendarMinutes`, `driveMinutes`, `vercelMinutes`, `supabaseMinutes`, `jiraMinutes`, `manualMinutes`).

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/lib/drafts/__tests__/drafts-service.test.ts src/lib/wellbeing/__tests__/weekly-summary.test.ts src/components/summary/__tests__/weekly-timeline-chart.test.ts`
  Expected: FAIL on missing `deployment`/`planning` and `vercelMinutes`/`supabaseMinutes`/`jiraMinutes`.

- [ ] **Step 3: Implement updates in `drafts/service.ts`, `draft-card.tsx`, `drafts-today-client.tsx`, `manual-activity-dialog.tsx`, `weekly-summary.ts`, `weekly-timeline-chart.tsx`, `weekly-summary-client.tsx`, `app-shell.tsx`, and `commands.ts`**

  Keep all existing keyboard shortcuts (`ArrowUp`/`ArrowDown`/`A`/`E`/`X`), tactile spring accept animation, `tabular-nums`, `sr-only` accessibility table on `WeeklyTimelineChart` (with columns for GitHub, Calendar, Drive, Vercel, Supabase, Jira, Manual, Total, Skor Kepadatan), and non-blocking paused-Supabase notice banner on `/drafts/today`.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/lib/drafts/__tests__/drafts-service.test.ts src/lib/wellbeing/__tests__/weekly-summary.test.ts src/components/summary/__tests__/weekly-timeline-chart.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/lib/drafts/service.ts src/actions/drafts.ts src/components/drafts/ src/lib/wellbeing/weekly-summary.ts src/components/summary/ src/components/app-shell.tsx src/lib/studio/commands.ts src/lib/drafts/__tests__/drafts-service.test.ts src/lib/wellbeing/__tests__/weekly-summary.test.ts src/components/summary/__tests__/weekly-timeline-chart.test.ts
  git commit -m "feat(v2): support 6 categories and multi-platform badges across Drafts Today, Weekly Summary, and AppShell"
  ```

---

### Task 10: Provider Routing Panels, Onboarding (`/onboarding`), Settings (`/settings/internship`), Privacy, & Seed

**Files:**
- Create: `src/components/provider-source-routing-panel.tsx` (Vercel, Supabase, Jira Cloud project/site selectors + PAT connect form for Vercel/Supabase + honest copy & paused/429 notices)
- Modify: `src/components/google-source-routing-panel.tsx` (add honest Meet/Zoom note per `prd-v2.md` §5.2)
- Modify: `src/hooks/use-unlink-account.ts` (support all `OAuthProvider` labels)
- Modify: `src/app/onboarding/page.tsx` (add optional DevOps & Task Integrations section for Vercel, Supabase, Jira Cloud in Step 2/3, keeping `'Lewati dulu'`)
- Modify: `src/app/(workspace)/settings/internship/page.tsx` (manage multi-account & resource routing for GitHub, Google, Vercel, Supabase, Jira Cloud)
- Modify: `src/app/privacy/page.tsx` (document metadata-only access for Vercel, Supabase, Jira Cloud, Meet/Zoom via Calendar)
- Modify: `src/db/seed.ts` (add 1 `vercel` `deployment` and 1 `jira` `planning` sample entry in demo seed so judges see all 6 categories in the 90-second demo)
- Test: `src/db/__tests__/seed.test.ts`

**Interfaces:**
- Produces in `src/components/provider-source-routing-panel.tsx`:
  - `export function ProviderSourceRoutingPanel(props: { accountId: string; provider: "vercel" | "supabase" | "jira"; accountLabel: string; sourceConfig: ProviderSourceConfig | null | undefined; syncErrorMessage?: string | null; onSaved: (nextConfig: ProviderSourceConfig) => void }): JSX.Element`
  - Renders:
    - **Vercel**: project checkboxes from `/api/providers/vercel/resources`, `include_setup_events` checkbox, save via `PATCH /api/linked-accounts`.
    - **Supabase**: project checkboxes from `/api/providers/supabase/resources`, badge `"Proyek terjeda (>7 hari idle)"` on `INACTIVE` projects, `include_ddl_logs` checkbox, honest microcopy *"Mengambil riwayat migrasi DB, Edge Functions, dan log DDL dalam 24 jam terakhir."*
    - **Jira Cloud**: cloud site + project checkboxes from `/api/providers/jira/resources`, `include_worklogs` checkbox, explicit note *"Mendukung Jira Cloud (`*.atlassian.net`)."*, and soft rate-limit hint if `syncErrorMessage` reports `429`.
  - Plus `export function PatConnectCard(props: { provider: "vercel" | "supabase"; onConnected: () => void })` calling `POST /api/linked-accounts/token` alongside the primary OAuth connect button (`/api/oauth/{provider}/connect?next=...`).

- [ ] **Step 1: Write failing test in `src/db/__tests__/seed.test.ts`**

  Extend `src/db/__tests__/seed.test.ts` to assert `seedDemoData` seeds at least one `deployment` (`source: "vercel"`) and one `planning` (`source: "jira"`) draft/activity alongside `coding`, `meeting`, and `manual` with AES-256-GCM encrypted titles (`isEncryptedPayload(...) === true`) and zero raw secrets.

- [ ] **Step 2: Run seed test to verify RED**

  Run: `npx vitest run src/db/__tests__/seed.test.ts`
  Expected: FAIL on missing `deployment` and `planning` demo entries.

- [ ] **Step 3: Implement `provider-source-routing-panel.tsx`, `use-unlink-account.ts`, `google-source-routing-panel.tsx`, `onboarding/page.tsx`, `settings/internship/page.tsx`, `privacy/page.tsx`, and `seed.ts`**

  Ensure every `<button>` has explicit `type="button"` or `type="submit"`, touch targets are `min-h-[44px]`, zero `text-red-`/`bg-red-` classes, and zero em-dashes (`—`) in UI copy.

- [ ] **Step 4: Run seed & a11y contrast tests to verify GREEN**

  Run: `npx vitest run src/db/__tests__/seed.test.ts src/lib/__tests__/a11y-contrast.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/components/provider-source-routing-panel.tsx src/components/google-source-routing-panel.tsx src/hooks/use-unlink-account.ts src/app/onboarding/page.tsx "src/app/(workspace)/settings/internship/page.tsx" src/app/privacy/page.tsx src/db/seed.ts src/db/__tests__/seed.test.ts
  git commit -m "feat(v2): add Vercel, Supabase, and Jira management UI across Onboarding, Settings, Privacy, and Seed"
  ```

---

### Task 11 (Optional v2.1 Stretch — `FR-20`): Zoom Webhooks & Browser Extension Metadata Ingest

> **Scope note:** Implement this task if including the optional v2.1 stretch endpoints (`FR-20` in `brd-v2.md` / `prd-v2.md` / `architecture-v2.md`); otherwise proceed directly to Task 12.

**Files:**
- Create: `src/app/api/webhooks/zoom/route.ts`
- Create: `src/app/api/ingest/extension/route.ts`
- Modify: `src/lib/crypto.ts` (if Zoom token pattern needed)
- Modify: `.env.example` (`ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_WEBHOOK_SECRET_TOKEN`, `EXTENSION_INGEST_SECRET`)
- Test: `src/app/api/webhooks/zoom/__tests__/zoom-webhook.test.ts`
- Test: `src/app/api/ingest/extension/__tests__/extension-ingest.test.ts`

**Interfaces:**
- Produces `POST /api/webhooks/zoom`:
  - Handles `endpoint.url_validation` (`plainToken` -> HMAC-SHA256 `encryptedToken` using `ZOOM_WEBHOOK_SECRET_TOKEN`).
  - Verifies `x-zm-signature` (`v0=hmac_sha256(secret, "v0:" + timestamp + ":" + rawBody)`) with `timingSafeEqual` and rejects stale/invalid signatures with `401`.
  - Handles `meeting.participant_joined`, `meeting.participant_left`, `meeting.ended` for matching linked `zoom` host account (`source = "zoom"`, `category = "meeting"`), storing metadata-only activity (`durationMinutes` from join/leave or start/end) and materializing drafts.
- Produces `POST /api/ingest/extension`:
  - Authenticates via `getRequestAuthUser(request)` OR signed `X-Extension-Ingest-Secret` (`timingSafeEqual` against `EXTENSION_INGEST_SECRET`) + Zod validation rejecting any DOM/content/transcript fields (`strict()` schema allowing only `platform: "google_meet" | "zoom" | "google_docs" | "google_sheets"`, `hostDomain`, `startedAt`, `endedAt`, `titleLabel`, `externalRef`).
  - Maps `google_meet`/`zoom` to `category = "meeting"`, `google_docs`/`google_sheets` to `category = "document"`, `source = "extension"`, `rawMetadata = { created_via: "browser_extension", host_domain }`.

- [ ] **Step 1: Write failing tests for Zoom CRC/HMAC webhook & Browser Extension metadata ingest**

  1. Create `src/app/api/webhooks/zoom/__tests__/zoom-webhook.test.ts`:
     - Verify `endpoint.url_validation` returns HTTP `200` with `{ plainToken, encryptedToken }` matching `HMAC-SHA256(ZOOM_WEBHOOK_SECRET_TOKEN, plainToken)`.
     - Verify invalid `x-zm-signature` returns `401`.
     - Verify valid signed `meeting.ended` event for a linked `zoom` account upserts a `source: "zoom"`, `category: "meeting"` activity with accurate duration and materializes a draft.
  2. Create `src/app/api/ingest/extension/__tests__/extension-ingest.test.ts`:
     - Verify unauthenticated / invalid `X-Extension-Ingest-Secret` returns `401`.
     - Verify payload containing forbidden DOM keys (e.g. `domHtml`, `bodyText`, `transcript`) is rejected with `400` by the `.strict()` Zod schema.
     - Verify valid active-tab payload (`platform: "google_meet"`, `hostDomain: "meet.google.com"`, `startedAt`, `endedAt`, `titleLabel`) returns `201`, stores `source: "extension"`, `category: "meeting"`, and `rawMetadata.created_via === "browser_extension"`.

- [ ] **Step 2: Run tests to verify RED**

  Run: `npx vitest run src/app/api/webhooks/zoom/__tests__/zoom-webhook.test.ts src/app/api/ingest/extension/__tests__/extension-ingest.test.ts`
  Expected: FAIL (`Cannot find module`).

- [ ] **Step 3: Implement `/api/webhooks/zoom/route.ts`, `/api/ingest/extension/route.ts`, and `.env.example` entries**

  Implement both route handlers with `timingSafeEqual` signature checks, strict metadata-only Zod validation, AES-256-GCM encryption on `activities.title`, `materializeDraftsForUser` + `recomputeDensitySignalsForUser`, and document `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_WEBHOOK_SECRET_TOKEN`, and `EXTENSION_INGEST_SECRET` in `.env.example`.

- [ ] **Step 4: Run tests to verify GREEN**

  Run: `npx vitest run src/app/api/webhooks/zoom/__tests__/zoom-webhook.test.ts src/app/api/ingest/extension/__tests__/extension-ingest.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

  ```bash
  git add src/app/api/webhooks/zoom/ src/app/api/ingest/extension/ .env.example
  git commit -m "feat(v2.1): add Zoom webhook and metadata-only browser extension ingest endpoints"
  ```

---

### Task 12: Public Release Migration Guide (`drive.file` + Picker), Docs Alignment, & Full CI Gates

**Files:**
- Create: `docs/google-drive-picker-migration.md` (documents migration from `drive.metadata.readonly` Testing mode `<= 100` users to `drive.file` Non-Sensitive + Google Picker API for public release >100 users without CASA audit, per `R-07` / `ADR-011`)
- Modify: `docs/contract.md` (reflect v2.0 6 categories, 6 providers, `provider_source_config`, and routes)
- Create/Modify: `CHANGELOG.md` (document `v2.0.0` release notes)

- [ ] **Step 1: Write `docs/google-drive-picker-migration.md`, update `docs/contract.md`, and update `CHANGELOG.md`**

  Document exact scope switch (`drive.metadata.readonly` -> `drive.file`), Google Picker API frontend token flow, `selected_drive_file_ids[]` coexistence in `GoogleSourceConfig`, and zero-CASA compliance verification.

- [ ] **Step 2: Run all CI & deployment verification gates**

  Run in sequence (with test/local Postgres env loaded):
  - `npm run typecheck` -> Expected: 0 errors
  - `npm run lint` -> Expected: 0 errors
  - `npm run db:migrate` -> Expected: applies `0003_*.sql` cleanly
  - `npm run test` -> Expected: all test suites pass (with `DATABASE_URL` / `TEST_DATABASE_URL` set, 0 failed, 0 unexpected skips)
  - `npm run build` -> Expected: Next.js production build succeeds
  - `npm run deploy:check` -> Expected: `[deploy:check] Static preflight checks passed.`

- [ ] **Step 3: Anti-scraping & secret-leakage grep audit (`AC-8.6`)**

  Run: `rg -n "puppeteer|playwright|gmail\.readonly|files\[\]\.patch" src/ package.json`
  Expected: zero matches in `src/` runtime code and `dependencies` in `package.json` (`playwright` / `@axe-core/playwright` appear only in `devDependencies` for `audit:a11y`).

- [ ] **Step 4: Commit docs & release notes**

  ```bash
  git add docs/google-drive-picker-migration.md docs/contract.md CHANGELOG.md
  git commit -m "docs(v2): add drive.file Picker migration guide, contract updates, and v2.0 changelog"
  ```
