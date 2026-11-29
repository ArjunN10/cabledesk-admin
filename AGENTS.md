# CableDesk CRM — Agent Architecture Reference

> **Read this first.** Every agent working on this codebase MUST read and follow
> every rule in this document before writing a single line of code.

---

## 1. Monorepo Structure

```
cabledesk-crm/
├─ apps/
│  ├─ api/          # Express 5 API (Node.js, ESM, TypeScript strict)
│  └─ web/          # Next.js 16 App Router (React 19, TypeScript strict)
├─ packages/
│  └─ shared/       # Shared types, enums, money utils, schemas, permissions
├─ docs/            # Architecture docs (read these before building features)
├─ docker-compose.yml
├─ turbo.json
└─ pnpm-workspace.yaml
```

## 2. Tech Stack & Exact Versions

| Technology | Version | Purpose |
|---|---|---|
| Node.js | 22 LTS | Runtime |
| pnpm | 11.x | Package manager |
| Turborepo | 2.x | Monorepo build orchestration |
| TypeScript | 7.x | Type safety (strict mode) |
| Next.js | 16.x | Frontend (App Router) |
| React | 19.x | UI library |
| Express | 5.x | Backend API framework |
| MongoDB | 7.x | Primary database |
| Mongoose | 8.x | ODM |
| Zod | 3.x | Schema validation |
| Tailwind CSS | 4.x | Styling |
| TanStack Query | 5.x | Server state management |
| Vitest | 3.x | Testing |
| pino | 9.x | Structured logging |

## 3. Architecture Rules (STRICT — NEVER violate)

### 3.1 Layering: Route → Controller → Service → Repository

```
Request → Router → Controller → Service → Repository → MongoDB
                       ↓              ↓
                   Validation     Business Logic
                   (Zod)          (no DB calls)
```

- **Router**: URL mapping + rate limiting. No business logic.
- **Controller**: Parse/validate request → call service → format response. No DB calls.
- **Service**: Business logic. Can call repositories and other services. Never touches `req`/`res`.
- **Repository**: DB queries ONLY. No business logic. All queries go through Mongoose models.

### 3.2 File Structure (api)

```
apps/api/src/
├─ config/          # env, db, logger
├─ middleware/       # auth, error, request-id, etc.
├─ modules/         # feature modules (each has: router, controller, service, repository, model)
│  ├─ auth/
│  ├─ clients/
│  ├─ payments/
│  ├─ dues/
│  ├─ wallet/
│  ├─ plans/
│  ├─ areas/
│  └─ ...
├─ app.ts           # Express app setup
└─ server.ts        # HTTP server + graceful shutdown
```

### 3.3 Module file naming

Each module must have:
- `<module>.router.ts` — Express router with route definitions
- `<module>.controller.ts` — Request handlers
- `<module>.service.ts` — Business logic
- `<module>.repository.ts` — DB access
- `<module>.model.ts` — Mongoose model + schema
- `<module>.types.ts` — TypeScript interfaces
- `<module>.schema.ts` — Zod schemas for request validation

## 4. Money Rules (NEVER violate — financial integrity)

> See `docs/MONEY_RULES.md` for complete rules.

**Summary:**

1. **ALL monetary values are stored and computed as integers in minor units** (paise for INR: 1 rupee = 100 paise).
2. **NEVER use JavaScript floats for money.** Use `toMinor()` / `fromMinor()` from `@cabledesk/shared`.
3. **ALWAYS call `assertMinorUnit(value, 'fieldName')` before storing or computing.**
4. **Display only**: use `format()` from `@cabledesk/shared` for human-readable strings.
5. **Ledger is append-only**: never update or delete ledger entries, only add reversals.
6. **All money operations require MongoDB transactions** (replica set required).

```typescript
// ✅ CORRECT
import { toMinor, assertMinorUnit, add, format } from '@cabledesk/shared';
const amountMinor = toMinor(parseFloat(req.body.amount)); // 10.50 → 1050
assertMinorUnit(amountMinor, 'amount');
const total = add(balanceMinor, amountMinor);

// ❌ WRONG — NEVER DO THIS
const amount = req.body.amount * 100; // floats, no validation
const total = amount + balance; // no assertion
```

## 5. Security Rules

1. **Never store tokens in `localStorage`** — use `httpOnly`, `secure`, `sameSite=strict` cookies.
2. **Password hashing**: always use `argon2id` (via `argon2` package). Never bcrypt/md5/sha.
3. **JWT**: short-lived access tokens (15 min), long-lived refresh tokens (7 days) in httpOnly cookies.
4. **Input validation**: every endpoint must validate with Zod before processing.
5. **No stack traces in production**: error handler must check `NODE_ENV`.
6. **Rate limit auth endpoints**: 10 requests / 15 min.
7. **NoSQL injection guard**: reject keys starting with `$` or containing `.`.
8. **Helmet + CSP**: always enabled, strict policy.

## 6. Database Rules

1. **Always use transactions** for operations that modify multiple documents (payments, dues, wallet).
2. **Replica set required**: transactions require a replica set. Never connect to standalone in production.
3. **Soft deletes only**: never `deleteOne()` on client, payment, or ledger records. Use a `deletedAt` timestamp.
4. **Timestamps**: all models must have `createdAt` and `updatedAt` (use `{ timestamps: true }` in Mongoose).
5. **Indexes**: always create compound indexes for queries. Never scan full collections.
6. **ObjectId references**: use `Types.ObjectId` for all foreign keys.

## 7. Naming Conventions

| Item | Convention | Example |
|---|---|---|
| Variables | `camelCase` | `clientId`, `amountMinor` |
| Types / Interfaces | `PascalCase` | `ClientDocument`, `PaymentService` |
| Enums | `PascalCase` values | `PaymentStatus.POSTED` |
| Files | `kebab-case` | `client.service.ts`, `payment.repository.ts` |
| API routes | `kebab-case`, plural | `/api/v1/clients`, `/api/v1/monthly-dues` |
| DB collections | `camelCase` plural | `clients`, `monthlyDues`, `ledgerEntries` |
| Env vars | `SCREAMING_SNAKE_CASE` | `MONGODB_URI`, `JWT_SECRET` |

## 8. Available Commands

Run from the monorepo root:

```bash
pnpm dev          # Start all apps in dev mode (hot reload)
pnpm build        # Build all packages and apps
pnpm lint         # Run ESLint across all packages
pnpm typecheck    # Run TypeScript type checking
pnpm test         # Run all tests (Vitest)
pnpm clean        # Remove all dist and .next folders
```

Run from individual packages:
```bash
cd apps/api && pnpm dev    # API dev server
cd apps/web && pnpm dev    # Next.js dev server
cd packages/shared && pnpm build  # Build shared package
```

## 9. Environment Variables

### apps/api/.env

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | Yes | `development` / `test` / `production` |
| `PORT` | No | API port (default: 4000) |
| `APP_NAME` | No | App name (default: CableDesk CRM) |
| `MONGODB_URI` | **Yes** | MongoDB connection URI (must be replica set) |
| `JWT_SECRET` | **Yes** | JWT signing secret (min 32 chars) |
| `JWT_ACCESS_EXPIRES_IN` | No | Access token expiry (default: 15m) |
| `JWT_REFRESH_EXPIRES_IN` | No | Refresh token expiry (default: 7d) |
| `CORS_ORIGIN` | No | Allowed origins (default: http://localhost:3000) |
| `LOG_LEVEL` | No | Pino log level (default: info) |
| `SMTP_HOST` | No | SMTP server host |
| `SMTP_PORT` | No | SMTP server port (default: 587) |
| `ENCRYPTION_KEY` | No | 32-byte hex key for field encryption |

### apps/web/.env

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | API base URL |
| `NEXT_PUBLIC_APP_NAME` | No | App name for display |

## 10. Git Commit Convention (Conventional Commits)

Format: `<type>(<scope>): <description>`

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`

Scopes: `api`, `web`, `shared`, `auth`, `clients`, `payments`, `dues`, `wallet`, `plans`

Examples:
```
feat(clients): add client suspension endpoint
fix(payments): correct minor-unit assertion in collection flow
docs(api): update API.md with payment endpoints
test(shared): add property tests for money utilities
```

## 11. App Constants

```typescript
// From @cabledesk/shared
export const APP_NAME = 'CableDesk CRM';
export const APP_VERSION = '0.1.0';
```

## 12. Response Envelope (all API responses)

```typescript
// Success
{ success: true, data: T, meta?: { page, limit, total, totalPages } }

// Error
{ success: false, error: { code: string, message: string, details?: unknown } }
```

## 13. Phase Roadmap

| Phase | Scope |
|---|---|
| **Phase 1** (current) | Foundation: monorepo, shared package, API skeleton, web skeleton |
| Phase 2 | Auth: users, roles, JWT, 2FA, login/logout |
| Phase 3 | Core: clients, areas, plans, services CRUD |
| Phase 4 | Billing: monthly dues, payments, allocation engine, wallet |
| Phase 5 | Reports, exports, notifications, audit log |
| Phase 6 | Mobile PWA, offline sync, backup system |
