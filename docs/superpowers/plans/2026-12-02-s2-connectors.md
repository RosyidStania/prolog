# Sprint 2A Implementation Plan

## Task 1: Shared Connector Types & GitHub Metadata Connector (TDD)
- Write failing tests in `src/lib/connectors/__tests__/github.test.ts` (`TC-S1-11`, `TC-S2-01`, `TC-S2-02`, `TC-S2-03`).
- Implement `src/lib/connectors/types.ts` and `src/lib/connectors/github.ts`.
- Verify green + commit.

## Task 2: Google Calendar & Google Drive Metadata Connectors (TDD)
- Write failing tests in `src/lib/connectors/__tests__/calendar.test.ts` (`TC-S2-04`) and `src/lib/connectors/__tests__/drive.test.ts` (`TC-S2-05` including DB `sync_states.cursor_token` persistence).
- Implement `src/lib/connectors/calendar.ts` and `src/lib/connectors/drive.ts`.
- Verify green + commit.

## Task 3: Review & Verification
- Run `npm run typecheck && npm run lint && npm run test && npm run build`.
- Whole-branch code review via fresh `research` subagent, TDD fix pass, and branch completion.
