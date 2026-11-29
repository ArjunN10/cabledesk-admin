# CableDesk CRM

> Production-ready Cable TV / Internet Operator CRM — built for small to mid-size ISPs and cable operators.

## Features (Planned)

- **Client management**: add, suspend, reactivate clients with full audit trail
- **Billing & dues**: auto-generate monthly dues, track payment status per client
- **Payment collection**: multi-method (cash, UPI, bank, card) with receipt generation
- **Wallet system**: advance payments, auto-allocation to future dues
- **Role-based access**: Super Admin, Admin, Collection Agent with granular permissions
- **Reports & exports**: Excel/PDF exports for collections, dues, client lists
- **Offline support**: PWA with background sync for field agents
- **Automated backups**: nightly MongoDB dumps, restore workflow

## Tech Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, TanStack Query
- **Backend**: Express 5, Node.js 22 LTS, TypeScript strict, ESM
- **Database**: MongoDB 7 (replica set), Mongoose 8
- **Monorepo**: pnpm workspaces + Turborepo 2
- **Auth**: JWT (httpOnly cookies), argon2id, optional 2FA (TOTP)

## Getting Started

### Prerequisites

- Node.js 22 LTS (`nvm use`)
- pnpm 11+
- MongoDB 7 (or Docker)

### Setup

```bash
# Install dependencies
pnpm install

# Copy env files
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# Start MongoDB (Docker)
docker compose up mongo mongo-init -d

# Start dev servers
pnpm dev
```

### URLs

- **Web**: http://localhost:3000
- **API**: http://localhost:4000
- **API Info**: http://localhost:4000/api/v1
- **Health**: http://localhost:4000/health/live

## Commands

```bash
pnpm dev        # Start all in dev mode
pnpm build      # Build everything
pnpm lint       # Lint all packages
pnpm typecheck  # Type check all packages
pnpm test       # Run all tests
```

## Documentation

| Doc | Description |
|---|---|
| [AGENTS.md](./AGENTS.md) | Architecture reference for AI agents |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | System architecture |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Architectural decision records |
| [docs/MONEY_RULES.md](./docs/MONEY_RULES.md) | Money handling rules |
| [docs/API.md](./docs/API.md) | REST API conventions |
| [docs/BACKUP_RESTORE.md](./docs/BACKUP_RESTORE.md) | Backup & restore guide |
| [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Deployment guide |

## License

Proprietary — All rights reserved.
