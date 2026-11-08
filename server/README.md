# Stage 1 server

Independent NestJS 11 / Express package. Requires Node 26+ and pnpm 12.16.1.
Run commands **inside `server/`**; its workspace and lockfile do not use the app's dependencies.

```sh
pnpm install --frozen-lockfile
pnpm build
PORT=3001 pnpm start
# Or compile/restart automatically when src changes:
PORT=3001 pnpm start:dev
# In another terminal:
API_URL=http://127.0.0.1:3001 pnpm smoke
```

Default bind is `127.0.0.1:3000`. `PORT` must be an integer 1–65535; supported
`HOST` values are loopback only: `127.0.0.1`, `::1`, `localhost`. Port 3000 may
already be occupied; do not stop other services. No environment files are loaded.
Stop with Ctrl-C. Each process restart **loses every record**; no database or disk storage exists.

- `GET /health`: Terminus liveness (no downstream checks).
- `/docs`: Swagger UI; `/docs-json`: OpenAPI, including DTOs and normalized errors.
- `GET/POST /accounts`, `GET/PATCH/DELETE /accounts/:id` (DELETE returns empty 204).
- Account: string `id` (generated UUID), `uid`, `name`, `bank`, `account`.
- Create accepts `name`, `bank`, `account`; PATCH accepts a nonempty subset.
  Names/banks trim to 1–10 characters; account is a **string** matching
  `^[\d-]{10,20}$`. Leading zeroes are preserved. Nulls and numeric accounts fail.
  Unknown fields, including `id` and `uid`, are stripped; unknown-only PATCH fails.
- Lists use deterministic lexical name order, then UUID order. Reads return copies.
- Errors: `{statusCode, code, message, path, timestamp}`. Messages are deliberately
  generic to avoid echoing submitted data. Server-generated `x-request-id` covers errors too.
- Request logs contain only method, route template (or `unmatched`), final response
  status, duration, request ID. Never log bodies, queries, headers, account numbers or UIDs.

## Demo boundary — not authentication

`x-demo-uid` is an optional, **spoofable partition selector**, not authorization.
Absent header means `demo-user`; supplied values must be single, nonempty after
trimming, at most 128 characters, without controls or commas. All CRUD operations
are scoped; other partitions see 404. The app supplies its existing Firebase UID;
this server does **not** verify Firebase identity. Anyone knowing a UID can spoof it.
Use synthetic fixtures only. Never expose this server publicly or use real user
records. No permissive CORS, authentication, payment API, database, rate limiting,
or production hardening is provided in Stage 1.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:cov
pnpm build
```

Tests use Node's test runner after **tsc compilation** so decorator/DI metadata
matches production. Unit and real loopback HTTP tests use isolated application
instances and ephemeral ports. Coverage checks all production source except the
process entrypoint (`main.ts`), with 80% minimum lines/branches/functions/statements.
`smoke` uses Node fetch with timeouts, unique synthetic partitions, and status-only
summaries; it deletes its own fixture. `API_URL` defaults to `http://127.0.0.1:3000`.
The optional Scarf dependency's install-time telemetry script is explicitly disabled.
