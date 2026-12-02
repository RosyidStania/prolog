# Sprint 1D Implementation Plan

## Task 1: Backend APIs & Helpers (TDD)
- `src/lib/github/repos.ts`: `fetchGitHubUserRepos()`, `normalizeAllowedRepos()`, `filterReposByAllowlist()`.
- `src/app/api/internship/route.ts`: `GET` & `PUT` (upsert `internships`, update `users.timezone` & `onboardingCompletedAt`).
- `src/app/api/internship/allowlist/route.ts`: `PATCH` (`allowedRepos`, `privateReposOptIn`).
- `src/app/api/linked-accounts/[provider]/route.ts`: `DELETE` (deletes `linked_accounts` row + encrypted tokens for authenticated user).
- `src/app/api/github/repos/route.ts`: `GET` (respects `repo` scope, hides private repos before opt-in, returns `hasPrivateScope`, `allowedRepos`, `repos`).
- Integration & unit tests: `src/app/api/internship/__tests__/onboarding-allowlist.test.ts` covering `TC-S1-09`..`TC-S1-12`.

## Task 2: Onboarding Wizard & Settings UI
- `src/hooks/use-unlink-account.ts` (or reusable helper component): 5-second `sonner` undo toast unlink without blocking modal (`TC-S1-10`).
- `src/app/onboarding/page.tsx`: Interactive 3-step wizard (`Profil Magang` -> `Tautan GitHub` -> `Tautan Google`), `Lewati dulu`, live provider status, and 5s undo unlink.
- `src/app/pengaturan/page.tsx`: Internship profile editor, linked accounts with 5s undo unlink, GitHub repo allowlist toggles, search filter, and metadata-only private repo opt-in button (`TC-S1-11`, `TC-S1-12`).
- Maintain strict Ink & Paper theme (`Playfair Display` + `Roboto Flex`), sharp rectangular controls (`rounded-none`), `>= 44px` touch targets, full keyboard accessibility, no em-dashes in UI copy.

## Task 3: Review & Verification
- Run `npm run typecheck && npm run lint && npm run test && npm run build`.
- Whole-branch code review via fresh `research` subagent, TDD fix pass, and branch completion.
