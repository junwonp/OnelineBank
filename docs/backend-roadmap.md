# 백엔드 학습 로드맵 — OnelineBank

> 이 문서는 **에이전트가 이어받아 작업하기 위한 단일 진입점**이다.
> 새 세션을 열면 이 파일 → `AGENTS.md` 순서로 읽고, 아래 "지금 할 일"에서 시작한다.

## 0. 목적

프론트엔드 개발자가 백엔드를 단계적으로 익히기 위한 개인 학습 프로젝트.
앱(Expo)은 그대로 두고, **Firebase 뒤에 있던 백엔드를 직접 만든 NestJS + PostgreSQL 서비스로 하나씩 교체**한다.

학습 목표 4개:

1. 런타임 & 프레임워크 (Node.js, NestJS)
2. 관계형 데이터베이스 (PostgreSQL, 스키마·트랜잭션·동시성)
3. 인증 & 인가 (세션/토큰, 해싱, 가드, 소유권)
4. 컨테이너화 & 인프라 (Docker, Compose, 마이그레이션, CI)

## 1. 전제와 제약

- 이 저장소는 **본인 소유**(`junwonp/OnelineBank`)이며 자유롭게 수정 가능하다.
- 앱은 2021년 해커톤 출품작 리빌드다. **실제 은행 API와 연결되어 있지 않다** → 금전 사고 위험 없음.
- 이 앱은 포트폴리오다. 따라서 **앱이 깨지면 안 된다.** Firebase는 검증이 끝날 때까지 남겨둔다.
- 한 번에 하나의 기능만 옮긴다. 각 단계 종료 시점에 앱이 정상 동작해야 한다.
- 커밋은 기존 컨벤션(`feat/fix/refactor/docs/test/chore`)을 따르고 에이전트 흔적을 남기지 않는다.

## 2. 현재 상태 (교체 지점 인벤토리)

| 파일 | 현재 역할 | 목표 |
|---|---|---|
| `app/api/transfer+api.ts` | 목 송금 API. `INITIAL_BALANCE = 5000000`, 수취인 이름 하드코딩, 지연 0.5~1.5s | NestJS `TransferModule`로 대체 |
| `features/auth/api/auth.ts` | Firebase 이메일/비밀번호 가입·로그인 | 자체 인증 API로 대체 |
| `features/auth/hooks/useAuthListener.ts` | `onAuthStateChanged` 구독 | 부트스트랩 시 refresh token으로 세션 복구 |
| `features/auth/store/useAuthStore.ts` | 사용자 상태 (Zustand) | 그대로 유지, 소스만 교체 |
| `features/accounts/api/index.ts` | Firestore `accounts` (uid 기준, name 정렬) 조회/추가 | `AccountsModule` REST로 대체 |
| `features/profile/api/index.ts` | Firestore `information` (id == uid) 조회 | `UsersModule` REST로 대체 |
| `features/messages/api/index.ts` | Firestore `messages`, 봇 id는 `bots{uid}` | `MessagesModule` REST(+선택: WebSocket)로 대체 |
| `features/remittance/api/transfer.ts` | `POST /api/transfer` 호출 | NestJS 엔드포인트로 URL만 변경 |
| `features/remittance/hooks/useChat.ts` | 메시지 파싱 → 생체인증 → 송금 | 유지. 서버가 검증 주체가 되도록 보강 |
| `features/remittance/utils/{parser,bank,account}.ts` | 클라이언트 파싱 유틸 | 유지 (서버 이관은 선택 과제) |

알아둘 점:

- `app.config.ts`의 `web.output`은 `static`이다. 따라서 `+api.ts`는 **정적 빌드에 포함되지 않는다.** 개발 서버에서만 동작하는 것으로 가정하고, 1단계에서 동작 여부를 먼저 확인한다.
- Firebase 프로젝트 설정은 `googleServices/`에 있고 gitignore 대상이다. 로컬에 이미 있으므로 지우지 않는다.
- 패키지 매니저는 `pnpm@12.16.1` 고정(Corepack). `package.json` 수정 시 `packageManager`를 건드리지 않는다.

## 3. 목표 아키텍처

```
Expo 앱 ──fetch(JSON)──> NestJS API ──> PostgreSQL
   │                         │
   │                         └─ (선택) Redis (refresh token, rate limit)
   └─ Expo SecureStore: refresh token 보관
```

- API는 같은 저장소의 `server/` 디렉터리에 둔다.
- 앱 → API 계약은 Swagger(`@nestjs/swagger`)로 문서화하고, 앱 타입은 그 계약에서 수동으로 맞춘다.
- 로컬: `server/`에서 `docker compose up` → API + Postgres. 앱은 `pnpm start`.
- 배포: Stage 4에서 결정. 그 전까지는 로컬만.

## 4. 설계 결정 (바꾸기 전에 이유를 먼저 읽기)

| 항목 | 결정 | 이유 |
|---|---|---|
| 프레임워크 | NestJS 11 + Express 어댑터 | 모듈/DI/가드/파이프 학습에 가장 적합. Fastify는 4단계 이후 성능 비교 과제로 |
| ORM | Prisma | 스키마 → 마이그레이션 → 타입이 한 흐름. TypeORM은 선택 비교 과제 |
| DB | PostgreSQL 17 (Docker) | 관계형 학습 목적. 로컬 설치 금지 |
| 금액 | 정수 최소단위 `bigint` (원 단위) | 부동소수점 금지. Prisma `BigInt`는 JSON에서 문자열로 직렬화 |
| 송금 | 트랜잭션 + `SELECT ... FOR UPDATE` + 멱등키 | 중복 요청/동시 요청이 잔액을 망가뜨리지 않게 |
| 원장 | `ledger_entries` 복식부기 (차변/대변 합 0) | 잔액 컬럼 하나만 두면 감사·정합성 검증이 불가능 |
| 인증 | access JWT(15분) + refresh token 회전(해시 저장) | 모바일은 httpOnly 쿠키가 번거롭다. SecureStore 사용 |
| 비밀번호 | argon2id | bcrypt보다 현대적. 파라미터는 OWASP 권장값 |
| 생체인증 | 성공 시 단기 `transfer_intent` 토큰 발급(5분) | 기기 확인과 서버 인가를 분리 |
| 멱등키 | `Idempotency-Key` 헤더, `(user_id, key)` unique | 재시도해도 송금은 한 번만 |

## 5. 단계별 계획

각 단계는 **작업 → 산출물 → 완료 기준(검증 명령)** 순서로 끝난다.
완료 기준을 통과하지 못하면 다음 단계로 넘어가지 않는다.

### Stage 1 — 런타임 & NestJS

목표: 목 API를 실제 서버 프로세스로 바꾸고, 앱이 그 서버를 바라보게 한다.

작업:

- [x] `server/` 생성: `nest new` 대신 수동 스캐폴드(pnpm, TypeScript strict)
- [x] `@nestjs/config`, `class-validator`, `class-transformer`, `@nestjs/swagger`, `@nestjs/terminus`
- [x] 전역 `ValidationPipe({ whitelist: true, transform: true })`
- [x] 공통 예외 필터: `{ statusCode, code, message, path, timestamp }`
- [x] 요청 로깅 인터셉터(request id 포함)
- [x] `GET /health` (DB 연결은 Stage 2에서 추가)
- [x] `AccountsModule` CRUD를 **인메모리 배열**로 구현
- [x] `features/accounts/api/index.ts`에 기능별 원격 어댑터 연결 (화면·훅 인터페이스 유지)
- [x] `EXPO_PUBLIC_API_URL` 환경변수 도입 (기본 `http://localhost:3000`)
- [x] Metro가 `server/node_modules`를 감시하지 않도록 `metro.config.ts`에 blockList 추가

산출물: `server/src/**`, 앱의 accounts 탭이 NestJS를 사용.

완료 기준:

```bash
cd server && pnpm start:dev
curl -s localhost:3000/health
curl -s -X POST localhost:3000/accounts -H 'content-type: application/json' -d '{"bank":"우리은행","account":"1002123456789","name":"홍길동"}'
curl -s localhost:3000/accounts
```

→ 앱 시뮬레이터에서 계좌 목록 조회/추가가 동작.

구현 및 검증 기록(2026-11-05):

- 실행 안내: [`backend-stage-1.md`](backend-stage-1.md), 구현 계획: [`backend-stage-1-plan.md`](backend-stage-1-plan.md).
- 서버는 독립 패키지·락파일을 사용하며, 루트 TypeScript·ESLint·Metro에서 `server/`를 제외했다.
- 앱은 `EXPO_PUBLIC_USE_REMOTE_ACCOUNTS=1`일 때만 Nest를 사용한다. 기본값은 Firebase이며, 원격 실패 시 자동 폴백하지 않는다.
- `x-demo-uid`는 기존 앱의 UID 계약을 유지하기 위한 **위조 가능한 데모 파티션**이지 인증이 아니다. 서버는 루프백에만 바인딩한다.
- 계좌의 빈 목록은 `[]`, 생성 응답은 `id`를 포함한 전체 객체로 통일했다. 첫 생성 캐시와 백엔드 전환 시 영속 캐시 무효화도 처리했다.
- 포트 3000은 기존 서비스가 사용 중이므로 검증은 3001에서 수행했다. 실제 HTTP CRUD·입력 검증·파티션 분리, 앱 어댑터와 서버 간 연동, 원격 모드 iOS·Android 번들 생성은 통과했다.
- 서버 60개·앱 어댑터 28개 테스트, 타입 검사, 빌드, 변경 소스 포맷 검사와 대상별 린트를 통과했다. 서버 줄 커버리지는 100%, 순수 앱 어댑터 모듈은 99%이며 네이티브 훅·Firebase 실제 호출은 이 수치에 포함하지 않는다. `expo lint`만으로는 새 기능·테스트 파일을 모두 검사하지 않으므로 `pnpm run lint:accounts`도 실행한다.
- 기존 Expo `POST /api/transfer`는 개발 서버에서도 404를 반환했다. 송금 이관은 Stage 2 범위이므로 이 단계에서는 수정하지 않았다.
- 초기 네이티브 화면 검증 차단은 기존 서명 개발 빌드와 Argent를 사용해 해소했다. 새 네이티브 빌드의 오래된 Node 경로 문제는 별도 로컬 환경 관찰로 남아 있으며 해당 설정은 변경하지 않았다.
- **[blocked] LSP 진단:** 로컬 LSP 데몬에 연결할 수 없다. 컴파일러 검사와 린트를 별도로 수행하며, LSP 정상 완료를 의미하지 않는다.
- 2026-11-06 추가 검증: 기존 네이티브 빌드를 Argent로 실행해 실제 화면을 확인했다. NativeWind shim의 `AssetRegistry` 누락은 pnpm 패치로 수정했고, 로그인·회원가입 빈 입력 안내와 아이콘·닫기·화면 복귀를 검증했다. 테스트는 총 91개 통과했다. 로그인 이후 계좌 화면과 실제 Firebase 롤백은 테스트 전용 계정 로그인 대기 상태다. 새 네이티브 빌드의 Node 경로 문제와 기존 빌드를 이용한 화면 검증 가능 여부는 구분한다.
- 2026-11-08 최종 검증: 승인된 합성 계정으로 가입·로그아웃·재로그인·세션 복구, 실제 Nest 계좌 GET 200 / POST 201, 재조회·앱 재실행, 서버 장애 표시와 복구, Nest 중지 상태의 Firebase 계좌 추가·재조회·재실행, 백엔드별 캐시 분리를 검증했다. 마지막에는 원격 모드와 정상 서버를 복구했다.
- Expo 58 개발용 dotenv 병합으로 API 주소가 바뀌던 문제는 gitignore 대상 최우선 로컬 파일의 공개 API 주소만 조정해 해결했다. Firebase의 불필요한 서버 정렬은 제거하고 기존 공유 정렬과 이름 필드 존재 여부를 유지해 복합 인덱스 없이 롤백할 수 있게 했다. 클라우드 인덱스·보안 규칙은 변경하지 않았다.
- 최종 자동 테스트는 계좌 33개·에셋 3개·서버 60개, 총 96개 통과했다. 자세한 범위와 별도 도구 제한은 [`backend-stage-1.md`](backend-stage-1.md)의 최종 인수 기록을 따른다.

### Stage 2 — 관계형 데이터베이스

목표: 인메모리 배열을 PostgreSQL로 옮기고, 송금을 트랜잭션으로 구현한다.

스키마 초안:

```
users(id, email unique, password_hash, name, created_at)
bank_codes(code pk, name)
accounts(id, user_id fk, bank_code fk, number, holder_name, created_at)  -- 주소록
wallets(id, user_id fk unique, balance bigint, version, updated_at)
transfers(id, user_id fk, from_wallet_id, to_account_id, amount bigint,
          status, idempotency_key, created_at, unique(user_id, idempotency_key))
ledger_entries(id, transfer_id fk, wallet_id fk, direction, amount bigint, created_at)
messages(id, user_id fk, bot_id, text, is_bot, created_at)
```

작업:

- [ ] `docker-compose.yml`: postgres:17-alpine, healthcheck, named volume, `127.0.0.1:5432:5432`
- [ ] Prisma init + 첫 마이그레이션
- [ ] Stage 1의 인메모리 저장소를 Prisma repository로 교체
- [ ] `AccountsModule`, `UsersModule`, `MessagesModule` 마이그레이션
- [ ] 제약: `amount > 0`, `number` unique per bank, FK on delete 정책
- [ ] 인덱스: `(user_id, created_at desc)` (메시지/거래내역)
- [ ] `TransferService`: 트랜잭션 + 지갑 행 잠금(id 오름차순) + 멱등키 재생
- [ ] 시드 스크립트: 데모 사용자 1명 + 지갑 잔액 5,000,000원
- [ ] 앱의 `useChat` 송금 성공/실패 응답을 서버 계약에 맞춤

완료 기준:

```bash
# 동시 중복 요청 → 원장 엔트리는 정확히 2건(차변 1 + 대변 1), 잔액 1회만 차감
seq 1 10 | xargs -P10 -I{} curl -s -X POST localhost:3000/transfers \
  -H 'content-type: application/json' -H 'Idempotency-Key: demo-1' \
  -H 'authorization: Bearer <access>' \
  -d '{"toAccountId":1,"amount":1000}'

# 음수 잔액 불가
# 잔액 초과 송금 → 400 + code=INSUFFICIENT_FUNDS
```

### Stage 3 — 인증 & 인가

목표: Firebase Auth를 자체 인증으로 교체한다.

작업:

- [ ] `users` 테이블 + argon2id 해싱, 비밀번호 정책
- [ ] `POST /auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/logout`
- [ ] refresh token: 회전, DB에 해시 저장, 재사용 감지 시 전체 세션 폐기
- [ ] `JwtAuthGuard`, `@CurrentUser()` 데코레이터
- [ ] 소유권 검사: 타인 계좌/메시지 접근 시 **404** (존재 여부 노출 방지)
- [ ] `@nestjs/throttler`로 로그인·송금 rate limit
- [ ] 로그인 실패 카운트 및 잠금
- [ ] 생체인증 → `POST /transfers/intent` (5분 토큰) → `POST /transfers`가 intent를 요구
- [ ] 앱: `expo-secure-store`에 refresh token, `useAuthListener`를 세션 복구로 재작성
- [ ] Firebase Auth 호출 제거 (Firestore는 Stage 2에서 이미 제거됨)

완료 기준:

- 앱에서 가입 → 로그인 → 앱 재시작 → 세션 유지 → 로그아웃
- access token 만료 후 자동 refresh (401 → refresh → 재시도 1회)
- 타인 리소스 접근 시 404
- 같은 refresh token 재사용 시 401 + 세션 폐기

### Stage 4 — 컨테이너화 & 인프라

목표: 새 머신에서 한 번에 뜨는 형태로 만들고 배포한다.

작업:

- [ ] 멀티스테이지 `Dockerfile` (deps → build → runtime, non-root)
- [ ] `docker-compose.yml` 확장: api + postgres + (선택) adminer
- [ ] 기동 시 `prisma migrate deploy`, 실패 시 즉시 종료
- [ ] `.env.example` 정리, 시크릿은 compose `env_file`/CI secrets로
- [ ] reverse proxy + TLS (Caddy 권장)
- [ ] GitHub Actions: lint → typecheck → test → build → image push
- [ ] 구조화 로그 + 에러 추적, 백업 스크립트
- [ ] README에 운영 절차(기동/중지/마이그레이션/복구) 추가

완료 기준:

```bash
git clone <repo> && cd repo/server
cp .env.example .env
docker compose up --build
curl -s localhost:3000/health   # {"status":"ok","db":"up"}
```

→ 실기기 앱에서 `EXPO_PUBLIC_API_URL`만 바꿔 정상 동작.

### Stage 5 — 선택 과제

- [ ] `@WebSocketGateway`로 메시지 실시간화 (Firestore onSnapshot 대체)
- [ ] Redis 어댑터로 다중 인스턴스 확장
- [ ] Fastify 어댑터로 전환 후 성능 비교
- [ ] `parser.ts` 로직 서버 이관 (클라이언트 신뢰 제거)
- [ ] OpenAPI에서 앱 타입 자동 생성

## 6. 마이그레이션 원칙 (어댑터 패턴)

Firebase를 한 번에 지우지 않는다. 각 feature의 api 모듈 안에서 구현만 교체한다.

```ts
// features/accounts/api/index.ts (개념 예시)
const USE_REMOTE = process.env.EXPO_PUBLIC_USE_REMOTE === '1';

const getAccounts = async (): Promise<Account[]> => {
  if (!USE_REMOTE) return getAccountsFromFirestore();
  return apiFetch<Account[]>('/accounts');
};

export const useAccounts = () => useQuery({ queryKey: accountKeys.all, queryFn: getAccounts });
```

- 훅 시그니처(`useAccounts`, `useSendMessage`, …)와 queryKey는 유지한다. 화면 코드는 건드리지 않는다.
- `USE_REMOTE`를 기능 단위로 켠다. 실패하면 즉시 끌 수 있어야 한다.
- Firebase 제거는 Stage 3 종료 후 별도 커밋으로 한다.

## 7. 참고 자료

- `../../bourse/apps/api` — 본인이 만든 NestJS + Fastify + `node-pg-migrate` + PostgreSQL + Docker Compose 구현. 각 단계가 끝나면 같은 문제를 어떻게 풀었는지 대조한다. (읽기 전용 참고, 복사 금지)
- `../../today-weather/supabase/migrations` — SQL 마이그레이션 작성 스타일 참고
- `../../whochu-v2/apps/backend` — Bun/Elysia/Drizzle/better-auth 기반. 인증·인프라 심화 비교용

## 8. 함정 / 주의

- **Metro**: `server/node_modules`를 감시하면 해시 충돌이 난다. Stage 1에서 `metro.config.ts` blockList를 반드시 추가.
- **Prisma BigInt**: JSON 응답에서 `Do not know how to serialize a BigInt`가 난다. 글로벌 인터셉터에서 문자열로 변환.
- **deadlock**: 지갑 두 개를 잠글 때 항상 id 오름차순으로 잠근다.
- **멱등키**: 실패 응답은 재생하지 않는다. 성공 응답만 저장하고, 처리 중 상태를 별도로 둔다.
- **pnpm 고정**: `packageManager` 필드를 바꾸면 EAS 빌드가 깨진다.
- **web.output: static**: API를 웹 빌드에 포함하려면 `server` 출력으로 바꿔야 한다. Stage 4까지는 로컬 네이티브만 검증.

## 9. 진행 상태

| 단계 | 상태 | 마지막 검증 |
|---|---|---|
| Stage 1 — NestJS | 완료 (iOS 시뮬레이터 기능 검증) | 2026-11-08: 테스트 96개·인증·실제 계좌 API·장애 복구·Firebase 롤백 통과 |
| Stage 2 — PostgreSQL | 시작 전 | — |
| Stage 3 — Auth | 시작 전 | — |
| Stage 4 — Infra | 시작 전 | — |

## 10. 지금 할 일 (다음 세션 시작점)

1. [`backend-stage-1.md`](backend-stage-1.md)의 최종 인수 결과와 실행·롤백 절차를 읽는다. Stage 1의 기능 검증은 완료했다.
2. 원격 계좌 API는 현재 로컬 포트 3001을 사용한다. 기존 네이티브 개발 빌드와 Argent QA 시뮬레이터를 재사용할 수 있으며 실제 사용자 데이터는 사용하지 않는다.
3. 사용자가 Stage 2 진행을 요청하면 PostgreSQL 17 Docker Compose와 상태 확인부터 시작한다. 이 문서에 기록된 스키마 초안과 제약을 먼저 검토한다.
4. 그다음 Prisma 초기 마이그레이션과 계좌 저장소 교체를 한 기능씩 진행한다. 인증은 Stage 3 전까지 Firebase를 유지한다.
5. 새 네이티브 바이너리가 필요할 때는 별도 로컬 Node 경로 문제를 먼저 해결한다. 이 단계 작업에서는 해당 로컬 설정을 변경하지 않았다.
