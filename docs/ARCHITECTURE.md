# System Architecture

## Overview

CableDesk CRM is a monorepo containing a backend API and a frontend web application, sharing common types and utilities through a shared package.

```
┌─────────────────────────────────────────────────────────────┐
│                        Client Browser                        │
│                    (PWA, offline-capable)                    │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTPS
┌──────────────────────────▼──────────────────────────────────┐
│                    Next.js Web (Port 3000)                   │
│            App Router · React 19 · Tailwind 4               │
│                 TanStack Query · Zod                         │
└──────────────────────────┬──────────────────────────────────┘
                           │ REST API (HTTPS)
┌──────────────────────────▼──────────────────────────────────┐
│                   Express API (Port 4000)                    │
│            Helmet · CORS · Rate Limit · HPP                  │
│         ┌──────────┬──────────┬──────────┬──────────┐       │
│         │  Auth    │ Clients  │ Payments │  Dues    │       │
│         │ Module   │  Module  │  Module  │  Module  │       │
│         └──────────┴──────────┴──────────┴──────────┘       │
│                    └── Service Layer ──┘                      │
│                    └── Repository Layer ──┘                   │
└──────────────────────────┬──────────────────────────────────┘
                           │ Mongoose ODM
┌──────────────────────────▼──────────────────────────────────┐
│               MongoDB 7 (Replica Set rs0)                    │
│            Transactions · Indexes · Change Streams           │
└─────────────────────────────────────────────────────────────┘
```

## Monorepo Structure

```
cabledesk-crm/
├─ apps/
│  ├─ api/              # Express 5 backend
│  │  └─ src/
│  │     ├─ config/     # env, db, logger
│  │     ├─ middleware/  # auth, error, guard middleware
│  │     ├─ modules/    # feature modules (router/controller/service/repo/model)
│  │     ├─ app.ts      # Express setup
│  │     └─ server.ts   # HTTP server + graceful shutdown
│  └─ web/              # Next.js 16 frontend
│     └─ src/
│        ├─ app/        # App Router pages and layouts
│        ├─ components/ # UI components (glassmorphic design)
│        ├─ lib/        # API client, query client, utilities
│        ├─ hooks/      # Custom React hooks
│        └─ stores/     # Zustand stores (UI state)
└─ packages/
   └─ shared/           # Shared types, money utils, enums, permissions
      └─ src/
         ├─ money/      # Integer minor-unit money arithmetic
         ├─ enums/      # All domain enums
         ├─ permissions/ # Permission constants and role sets
         ├─ allocation/ # Payment allocation interfaces (Phase 4)
         ├─ schemas/    # Common Zod schemas
         └─ utils/      # generateId, slugify, formatDate
```

## Data Flow

### Payment Collection Flow

```
Field Agent UI → POST /api/v1/payments
  → AuthMiddleware (verify JWT from httpOnly cookie)
  → PermissionCheck (collections:create)
  → PaymentController.create()
    → PaymentSchema.parse(body)         # Zod validation
    → PaymentService.collectPayment()
      → Session.startTransaction()       # MongoDB transaction
      → assertMinorUnit(amount, 'amount') # Money guard
      → ClientRepository.findById()
      → LedgerRepository.append(PAYMENT)  # Append-only
      → AllocationService.allocate()      # Oldest due first
        → MonthlyDueRepository.updateMany()
        → WalletRepository.credit()       # Overpayment
      → PaymentRepository.create()
      → Session.commitTransaction()
      → emit('payment.collected', payload)
    → 201 { success: true, data: payment }
```

### Authentication Flow

```
POST /api/v1/auth/login
  → Validate credentials (Zod)
  → UserRepository.findByEmail()
  → argon2.verify(password, hash)
  → [Optional] TOTP.verify()
  → Sign JWT (15m access + 7d refresh)
  → Set httpOnly cookies (no localStorage)
  → Return { success: true, data: user }
```

## Module Breakdown (Phase Roadmap)

| Module | Phase | Description |
|---|---|---|
| `config` | 1 | env, db, logger |
| `auth` | 2 | login, logout, refresh, 2FA |
| `users` | 2 | CRUD, roles, permissions |
| `areas` | 3 | Geographic area management |
| `plans` | 3 | Service plan definitions |
| `services` | 3 | Client service subscriptions |
| `clients` | 3 | Client CRUD, suspension |
| `dues` | 4 | Monthly due generation/tracking |
| `payments` | 4 | Payment collection, voiding |
| `wallet` | 4 | Wallet credits, top-ups, debits |
| `ledger` | 4 | Append-only financial ledger |
| `allocation` | 4 | Payment allocation engine |
| `reports` | 5 | Analytics, exports (Excel/PDF) |
| `notifications` | 5 | In-app + WhatsApp alerts |
| `audit` | 5 | Action audit log |
| `backup` | 6 | MongoDB backup/restore |
| `sync` | 6 | Offline sync for mobile agents |

## Key Design Decisions

See `docs/DECISIONS.md` for full rationale.

- **ESM everywhere**: `"type": "module"` in all packages for future compatibility
- **Replica set required**: enables transactions for financial operations
- **Integer money**: eliminates floating-point errors in financial calculations
- **Append-only ledger**: financial audit trail, no updates or deletes
- **httpOnly cookies**: prevents XSS token theft
- **argon2id**: strongest password hashing algorithm available
