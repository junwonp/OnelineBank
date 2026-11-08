# Stage 1 Implementation Plan

## Scope

Implement the approved backend roadmap's NestJS stage only. Keep Firebase authentication,
screens, account hooks, and query keys unchanged. No database, transfer backend, or deployment.

## Contract

- Independent `server/` package: NestJS 11, Express, strict TypeScript, separate lockfile.
- `GET /health`, Swagger at `/docs`, OpenAPI at `/docs-json`.
- `GET/POST /accounts`, `GET/PATCH/DELETE /accounts/:id`.
- Account responses retain string `id`, `uid`, `name`, `bank`, and `account` fields.
- `x-demo-uid` partitions local records; missing header uses `demo-user`. This is spoofable,
  unauthenticated demo scoping, not authorization. Never expose this server publicly.
- App sends its current Firebase UID so existing address-book lookup remains compatible.
- Validate input with class-validator and the global whitelist/transform pipe.
- Error envelope: `statusCode`, `code`, `message`, `path`, `timestamp`.
- Generate request IDs server-side; log metadata only, never payloads, headers, or UIDs.
- Default host/port: `127.0.0.1:3000`; verification may override the occupied port.
- App flag: `EXPO_PUBLIC_USE_REMOTE_ACCOUNTS=1`; default remains Firebase.
- API URL: `EXPO_PUBLIC_API_URL`, default `http://localhost:3000`.
- Do not silently fall back to Firestore after HTTP failure.

## Parallel Work

1. Server lane: scaffold, RED/GREEN unit and HTTP tests, health/config/error/logging,
   in-memory scoped CRUD, OpenAPI, build/lint/typecheck/coverage, live smoke script.
2. Client lane: isolate server from Metro/TypeScript/ESLint, implement the reversible
   adapter, validate HTTP responses, preserve created IDs and empty arrays, correct
   first-create cache handling, invalidate persisted snapshots on backend switches.
3. Integration: run both lanes' checks, real-process HTTP tests and iOS bundle compilation.
4. Review: review code quality, type safety, input boundaries, and roadmap compliance;
   address actionable findings and repeat checks.
5. Evidence: write the Stage 1 runbook and update the roadmap with passed and blocked checks.

## Acceptance Gates

- Server lint, typecheck, tests, coverage (80% minimum), and build pass.
- Client tests, lint, and typecheck pass; root package-manager pin stays unchanged.
- Real health/CRUD/validation/scoping checks pass; restart clears memory.
- Metro loads and compiles the native bundle without scanning server dependencies.
- Native account list/create and live Firebase rollback require a safe synthetic identity
  and working development build. Do not claim these passed without running them.
- No commits or changes to secrets, local Xcode settings, or unrelated user modifications.

## Baseline Evidence

- Root typecheck passed; lint has one existing missing-dependency warning in tabs layout.
- Port 3000 is occupied by an existing service; use a different verification port.
- Expo dev server status and baseline iOS bundle returned HTTP 200.
- Existing `/api/transfer` returned HTTP 404. Keep it unchanged in this stage.
- Existing native build failed before changes: its RN dependency script references a
  nonexistent Node executable. Native UI verification is blocked until that is resolved.
