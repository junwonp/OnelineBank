# Stage 1: Local API and Reversible Accounts Migration

## What This Stage Teaches

The Expo app stays in place. A separate NestJS process handles account address-book
requests, initially using memory instead of a database. Firebase still handles login,
and remains the default accounts backend until the remote feature flag is enabled.

Request flow:

```text
Existing account screen
  -> existing TanStack Query hook
  -> selected accounts adapter
  -> HTTP request
  -> Nest controller and validation
  -> in-memory accounts service
  -> JSON response and query cache
```

The controller maps HTTP requests to service methods. DTOs describe permitted input;
the global validation pipe checks it. The service owns the array of accounts. The
exception filter gives failures a consistent response shape. Request IDs correlate
metadata-only logs without logging account details.

## Safety Boundary

- This is a local learning server, not a banking service or production backend.
- There is no database. Restarting the server deletes its in-memory accounts.
- There is no server authentication. `x-demo-uid` is a spoofable partition key only.
- The app sends its current Firebase UID to preserve existing address-book lookup.
- Header-free curl examples use the synthetic `demo-user` partition, which is separate
  from a signed-in app's partition.
- Bind to loopback by default. Never expose this demo API on a public network.
- Use synthetic account records and a designated test identity only.
- Do not share local environment files, Firebase configuration, or real account output.

## Start the Server

Run from the repository root:

```bash
pnpm --dir server install --frozen-lockfile
pnpm --dir server start:dev
```

If port 3000 is already occupied:

```bash
PORT=3001 pnpm --dir server start:dev
```

Use the same port for every command and the app's API URL. The commands below use 3001.

```bash
curl -i http://localhost:3001/health
curl -i -X POST http://localhost:3001/accounts \
  -H 'content-type: application/json' \
  -d '{"bank":"Demo Bank","account":"0000000000000","name":"Demo A"}'
curl -i http://localhost:3001/accounts
```

Open `http://localhost:3001/docs` for Swagger and `/docs-json` for OpenAPI. A new server
starts with an empty account list. POST returns the full created account, including
its string ID; use that ID for GET, PATCH, and DELETE at `/accounts/:id`.

Errors use `statusCode`, `code`, `message`, `path`, and `timestamp`. Account numbers
are strings so leading zeros survive. Unknown input fields are stripped; ownership
and IDs cannot be assigned through a request body.

## Switch the App

Stop any existing Metro process for this project before restarting with the selected
backend. Environment changes require a full app reload, not only Fast Refresh.

Expo 58's development transformer builds `expo/virtual/env` by merging dotenv file
values after the shell environment. If another local dotenv file already declares
`EXPO_PUBLIC_API_URL`, a shell prefix alone may not select the intended endpoint.
Set this public value in the highest-priority, gitignored `.env.development.local`
and keep its port in sync with Nest. Preserve unrelated local settings; never dump
existing environment files while diagnosing the connection.

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:3001
```

iOS simulator:

```bash
EXPO_PUBLIC_USE_REMOTE_ACCOUNTS=1 \
EXPO_PUBLIC_API_URL=http://localhost:3001 \
pnpm start --dev-client --clear
```

Standard Android emulator:

Change the same public key in `.env.development.local` to
`http://10.0.2.2:3001` before starting Metro. The shell value below and the highest
priority dotenv value must agree.

```bash
EXPO_PUBLIC_USE_REMOTE_ACCOUNTS=1 \
EXPO_PUBLIC_API_URL=http://10.0.2.2:3001 \
pnpm start --dev-client --clear
```

The project requires a native development build; Expo Go cannot load its Firebase and
MMKV modules. This Stage 1 server only permits loopback hosts, so physical-device access
is intentionally unsupported. Supporting a private-network bind requires a separately
reviewed change; do not assume `HOST=0.0.0.0` works. Expo tunnel mode does not automatically
expose the separate Nest server.

Verify an empty account list, create a synthetic account, reload/refetch, then verify
it remains visible while the server process is running. Stop the server and attempt
another create: the app must surface an error, not silently write to Firebase.

## Roll Back to Firebase

For a controlled rollback, temporarily set the public backend flag to `0` in
`.env.development.local` as well. Preserve all other local settings. This avoids
another dotenv file overriding the shell flag under Expo 58's development merge.
Stop Metro, then restart and fully reload:

```bash
EXPO_PUBLIC_USE_REMOTE_ACCOUNTS=0 pnpm start --dev-client --clear
```

Firebase is also the default when the flag is absent. Changing the selected backend
or remote URL invalidates the persisted query snapshot so records from the previous
backend are not restored. Existing query keys remain unchanged.

After the rollback check, remove only the temporary flag override and restart Metro
with the remote command above. The current local file retains only the public API
endpoint; it does not permanently force a backend selection.

Live Firebase checks require an explicitly designated synthetic test identity/project.
Do not use production records to verify rollback. Stage 1 does not establish complete
multi-user query-cache isolation: clear the accounts query and persisted snapshot when
deliberately switching demo identities.

## Verification Status

Stage 1 must not be marked complete until native account list/create and safe Firebase
rollback have been verified. The following post-change checks passed on 2026-11-05:

- Server frozen-lockfile installation, lint, typecheck, build, and 60 tests.
- Server coverage: 100% lines/statements/functions, 95.04% branches; process entrypoint excluded.
- Client adapter/config/cache tests: 28 passed. Coverage of those pure modules was 99%
  lines/statements, 89.89% branches, and 95.34% functions. This excludes the native
  Firebase/hook wiring module and is not whole-app coverage.
- Live `/health` returned HTTP 200. The smoke script verified create/list/read/update/delete,
  cross-partition 404s, invalid input, malformed JSON, and generated request IDs.
- The actual client adapter against the live API verified sorting, first-create cache,
  existing chat address-book lookup, validation errors, and no Firebase access.
- Final remote-enabled iOS and Android development bundles both returned HTTP 200 after
  installing server dependencies. This verifies compilation, not native screen behavior.
- Root typecheck passed. The server subtree is absent from its TypeScript file list;
  Metro excludes server sources, dependencies, and output while retaining client sources.
- `start:dev` was exercised interactively and its health endpoint returned HTTP 200.
  An independent process restart check confirmed that stored accounts disappear.
- Targeted lint and changed-source formatting passed. Targeted lint reports three
  CommonJS `require` style warnings in the existing Metro configuration style; root
  Expo lint reports the one pre-existing hook-dependency warning. Both have zero errors.
- Independent read-only review found no additional blocking defects in the Stage 1 scope.

Repeat the live server checks with:

```bash
API_URL=http://127.0.0.1:3001 pnpm --dir server smoke
pnpm --dir server test:cov
pnpm run test:accounts
pnpm run lint:accounts
pnpm run lint
pnpm exec tsc --noEmit
```

`expo lint` does not cover every feature/test/config file in this repository. Run
`lint:accounts` as well as the existing root command for this stage's added code.

When diagnosing remote accounts, compare only the two public endpoint settings in
both the serialized bundle and Hermes's `expo/virtual/env`. A correct environment
prelude alone is insufficient: a later dotenv merge can still replace the address.
Require the live accounts configuration to match the intended endpoint and a real
Nest `GET /accounts` response before treating an empty list as a successful query.

Baseline checks before changes:

- App TypeScript check passed.
- App lint had zero errors and one existing hook-dependency warning in the tabs layout.
- Expo dev-server status and iOS development bundle returned HTTP 200.
- Existing Expo `POST /api/transfer` returned HTTP 404. Transfer migration is out of scope.
- Native Xcode build failed in the React Native dependencies script because its local
  configuration points to a Node executable that no longer exists. Local Xcode
  environment files were not changed. Native UI verification is blocked by this setup.
- The LSP daemon was unavailable; compiler and lint checks are the fallback evidence,
  not a claim that editor diagnostics passed.

## Native Smoke Follow-up: 2026-11-06

Argent launched an existing signed development build on an isolated QA simulator
and loaded the current Metro bundle. Rebuilding from source still has the local
Node-path issue above, but that does not prevent testing the existing native build.

Empty login initially triggered `getAssetByID` on an undefined registry. NativeWind's
`react-native-css` components shim omitted React Native's public `AssetRegistry`
export. A reproducible [dependency patch](../patches/README.md) restores that lazy
export without removing icons, changing UI code, or upgrading dependencies.

- Three asset-export regression tests failed before the patch and pass after it.
- All 91 automated tests passed: 60 server, 28 accounts, and 3 asset-export tests.
- Frozen-lockfile installation, TypeScript, targeted ESLint, and formatting passed.
- On the real iOS simulator, empty login and signup display the expected email-required
  snackbar and warning icon. Repeated display, tap-to-dismiss, and navigation back to
  login also passed. No asset-loading error appeared in the fresh Metro log.
- Snackbar accessibility-tree exposure was not confirmed; visual verification does
  not establish screen-reader behavior.
- At this point, protected account screens and live Firebase rollback still required
  an authorized synthetic identity. This historical blocker was resolved by the
  authenticated verification and final acceptance checks below.

## Authenticated Accounts Follow-up: 2026-11-07

The user authorized a synthetic Firebase identity. Real signup, logout, login with
the same generated credentials, and session restoration after native app restart
passed. Credential values remained local; project-side temporary secret files were
removed after use.

The authenticated address book initially targeted a different endpoint and received
HTTP 401 without reaching Nest. The served bundle's environment prelude was correct,
but Expo 58's development dotenv merge replaced that value in `expo/virtual/env`.
The public local override described above corrected the runtime endpoint without
changing application, authentication, Babel, or Metro code.

Verified through Argent on the isolated iOS simulator:

- The runtime endpoint assertion failed before the override and passes after it.
- Empty account-list query: actual Nest `GET /accounts` returned 200.
- Empty create form: validation message displayed; no POST was sent.
- Synthetic account creation: actual Nest `POST /accounts` returned 201 and the row
  displayed `DemoQA`, `우리`, and `0000000000000` without losing leading zeros.
- Explicit server refetch and native app restart/refetch returned GET 200 and retained
  the same row while the server remained running.
- The 28 accounts tests, 3 asset-export tests, and 60 server tests passed. TypeScript
  and lint had no errors; the existing lint warnings and unavailable LSP remain.

Server-outage handling and recovery passed. The subsequent Firebase rollback exposed
an index-dependent legacy query; its correction and final verification are recorded
below.

## Stage 1 Acceptance: 2026-11-08

The Firebase query combined a UID equality filter with server-side name ordering,
requiring an unavailable composite index. A native diagnostic confirmed that the
ordered query failed with an index requirement while the same UID-only read passed.
The redundant Firestore ordering was removed because the shared accounts client
already sorts by name and document ID. A local field-existence filter preserves
the old exclusion of documents missing `name`, including its treatment of null and
empty fields. No cloud index, security rule, or provider setting was changed.

Final observed acceptance results on the isolated iOS simulator:

| Boundary          | Evidence                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| Authentication    | Genuine signup, logout, same-identity login, and native restart session restoration passed.                           |
| Remote accounts   | Real Nest GET 200, POST 201, refetch, and relaunch displayed the synthetic row and preserved leading zeros.           |
| Server outage     | A valid create failed visibly, stayed on the form, and produced no phantom record or silent Firebase fallback.        |
| Recovery          | Restarting Nest reset memory as designed; healthy reads resumed.                                                      |
| Firebase rollback | With Nest stopped, Firebase mode created `RollbackQA` and displayed it after real refetch and native restart/refetch. |
| Cache isolation   | The remote row did not appear in Firebase mode; the Firebase row did not appear after restoring remote mode.          |
| Final restoration | Remote mode, the correct local endpoint, Nest health 200, and a fresh `DemoQA` POST 201 / GET 200 were verified.      |

The five new Firebase-host regression cases run the actual `prefetchAccounts` export.
They cover UID scope, sorting and ID preservation, field-existence parity, empty
lists, SDK error propagation, and no-I/O behavior without authentication. The test
was observed failing before the correction and passing after it. Automated suites
contain 96 passing tests: 33 accounts, 3 asset-export, and 60 server tests.

Stage 1's functional acceptance gates are complete. This is not a claim of new iOS
binary-build success, Android native E2E coverage, screen-reader verification, or
production readiness. The local Xcode Node-path issue and unavailable LSP daemon
remain separate tooling observations. PostgreSQL, server authentication, and
deployment remain later roadmap stages.
