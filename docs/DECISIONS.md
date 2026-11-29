# Architectural Decision Records

## ADR-001: Monorepo with pnpm + Turborepo

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: Need to share types, money utilities, and enums between the API and web app without publishing to npm.

**Decision**: Use pnpm workspaces for package management and Turborepo for build orchestration.

**Rationale**:
- `workspace:*` protocol for internal packages — no need to publish
- Turborepo caches build artifacts, making CI fast
- pnpm's strict symlink behavior prevents phantom dependencies
- Single repo = atomic commits across packages

---

## ADR-002: ESM Only (no CommonJS)

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: Node.js is moving to ESM. Mixing CJS and ESM causes complex interop issues.

**Decision**: All packages use `"type": "module"`. All imports use `.js` extensions.

**Rationale**:
- Node.js 22 LTS has full ESM support
- Express 5 supports ESM
- Cleaner code, no `require()` / `__dirname` hacks
- Future-proof: CJS support in Node.js may be deprecated

**Consequence**: tsx for local dev (handles ESM + TypeScript), tsc for production builds.

---

## ADR-003: Integer Minor Units for Money

**Date**: 2026-11-12  
**Status**: Accepted — NEVER override

**Context**: JavaScript floats cause rounding errors (0.1 + 0.2 ≠ 0.3), which is catastrophic for financial data.

**Decision**: All monetary values stored as integers in minor units (paise = 1/100 rupee).

**Rationale**:
- Eliminates floating-point drift
- Database stores exact integers (no BSON Decimal128 complexity needed)
- Simple arithmetic: `1050 + 500 = 1550` (never `10.50 + 5.00 = 15.50`)
- `assertMinorUnit()` catches bugs at the boundary

---

## ADR-004: MongoDB Replica Set Required

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: Multi-document financial transactions require ACID guarantees.

**Decision**: MongoDB must be deployed as a replica set (even single-node `rs0` in dev).

**Rationale**:
- Multi-document transactions require replica sets in MongoDB
- Payment allocation touches: Payment, MonthlyDue (multiple), Wallet, Ledger — atomicity required
- Single-node replica set adds ~1ms latency but enables transactions

---

## ADR-005: httpOnly Cookies for Auth Tokens

**Date**: 2026-11-12  
**Status**: Accepted — NEVER override

**Context**: JWTs stored in localStorage are vulnerable to XSS attacks.

**Decision**: Access tokens and refresh tokens stored in httpOnly, secure, sameSite=strict cookies.

**Rationale**:
- httpOnly prevents JavaScript access, mitigating XSS
- sameSite=strict prevents CSRF attacks
- Pairs with CSRF token header for mutations (Phase 2)

---

## ADR-006: argon2id for Password Hashing

**Date**: 2026-11-12  
**Status**: Accepted — NEVER override

**Context**: Need a secure password hashing algorithm resistant to GPU attacks.

**Decision**: Use argon2id via the `argon2` npm package.

**Rationale**:
- argon2id is the OWASP recommended algorithm as of 2024
- Resistant to both side-channel (argon2i) and GPU attacks (argon2d)
- bcrypt limited to 72 bytes, scrypt less established in Node.js ecosystem

---

## ADR-007: Append-Only Ledger

**Date**: 2026-11-12  
**Status**: Accepted — NEVER override

**Context**: Financial audit requirements demand an immutable record of all transactions.

**Decision**: The `LedgerEntry` collection is append-only. No updates, no deletes. Corrections via REVERSAL entries.

**Rationale**:
- Complete audit trail for regulatory compliance
- Reversals make intent explicit
- Balance can always be recomputed from ledger entries
- Prevents accidental (or malicious) balance manipulation

---

## ADR-008: Zod for All Validation

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: Need consistent validation across API and web.

**Decision**: Zod for all schema validation (API request bodies, env vars, shared schemas).

**Rationale**:
- Single source of truth for types (TypeScript type inferred from schema)
- Works in both Node.js and browser
- Used for env validation too (fail-fast on missing config)
- Strong ecosystem (react-hook-form + @hookform/resolvers)

---

## ADR-009: Next.js App Router (not Pages Router)

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: Choosing Next.js rendering strategy.

**Decision**: Next.js 16 App Router with React Server Components.

**Rationale**:
- Server Components reduce client bundle size for data-heavy pages
- Streaming support for large reports
- Built-in layouts, error boundaries, loading states
- Official Next.js recommendation since v13

---

## ADR-010: Glassmorphic Design System

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: Need a cohesive UI design for the CRM dashboard.

**Decision**: Glassmorphic design with Indigo/Violet primary, Cyan accent, dark mode default.

**Rationale**:
- Modern, professional look for internal tooling
- CSS variables enable easy theming
- Tailwind CSS v4 + custom utilities for glass surfaces
- Dark mode default suits operators working in dim environments (server rooms, field)

---

## ADR-011: Tailwind CSS v4 with `@tailwindcss/postcss`

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: In Tailwind CSS v4, the PostCSS plugin moved to `@tailwindcss/postcss` and CSS import directives changed from `@tailwind base;` to `@import "tailwindcss";`.

**Decision**: Install `@tailwindcss/postcss` and configure `postcss.config.mjs` with `'@tailwindcss/postcss': {}`, updating `globals.css` to `@import "tailwindcss";`.

---

## ADR-012: TypeScript 5.8 Pinning for Tooling & ESLint Compatibility

**Date**: 2026-11-12  
**Status**: Accepted

**Context**: TypeScript 7.0 was recently published on npm, but ESLint's `typescript-eslint` AST parser has an explicit gate check `versionMajor >= 7` that throws an unsupported error.

**Decision**: Pin TypeScript to `~5.8.3` across the monorepo until `typescript-eslint` officially supports TS 7.0.

**Rationale**:
- Ensures 100% clean typecheck and linting across all monorepo workspaces without workarounds or disabled rules.
- Fully supports strict mode, `noUncheckedIndexedAccess`, NodeNext module resolution, and React 19 / Next.js 16.
