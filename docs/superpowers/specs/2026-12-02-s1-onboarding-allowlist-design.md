# Sprint 1 — Tahap 1D: Onboarding Wizard, Unlink Undo & GitHub Repo Allowlist

## Goals (`TC-S1-09` .. `TC-S1-12`)
1. **3-step Onboarding Wizard (`/onboarding`)**:
   - Step 1: Internship profile (`companyName`, `roleTitle`, `supervisorName`, `startDate`, `endDate`, `weeklyTargetHours`, `timezone`) persisted to `internships` and `users.timezone`.
   - Step 2: GitHub linking with live status (`Terhubung`, `Perlu taut ulang`, `Belum ditaut`), `Lewati dulu`, and keyboard-accessible unlink.
   - Step 3: Google Calendar & Drive linking (no Gmail) with live status, `Lewati dulu` / finish (`onboardingCompletedAt`), and keyboard-accessible unlink.
2. **Unlink with 5-second `sonner` Undo Toast (`TC-S1-10`)**:
   - No blocking confirmation modal.
   - Clicking `Putuskan tautan` starts a 5s timer + `sonner` toast with `Batalkan` action; cancelling within 5s aborts unlink; letting 5s expire calls `DELETE /api/linked-accounts/[provider]` and removes tokens from PostgreSQL.
3. **GitHub Repo Allowlist & Private Repo Opt-in (`TC-S1-11`, `TC-S1-12`)**:
   - `GET /api/github/repos`: returns metadata-only repo list (`fullName`, `name`, `owner`, `isPrivate`, `description`, `updatedAt`). Before `repo` scope opt-in, private repos are hidden (`visibility=public` + defensive filter). After re-consent via `/api/oauth/github/start?private=true&next=/pengaturan`, private repos appear with `Private` badge.
   - `PATCH /api/internship/allowlist`: validates `owner/repo` format, persists `internships.allowed_repos` (and `private_repos_opt_in`).
   - Reusable helper `resolveAllowedReposForUser()` guarantees connectors only read repos present in `internships.allowed_repos`.
   - Full `/pengaturan` UI for internship profile, linked accounts (with 5s undo unlink), GitHub repo allowlist toggles, and metadata-only private repo opt-in disclosure.

## Non-Goals
- Full GitHub/Calendar/Drive sync connectors (Sprint 2A).
- Sync job orchestrator & cron (Sprint 2B).
