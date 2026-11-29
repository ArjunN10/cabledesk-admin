# API Reference

## Base URL

```
http://localhost:4000/api/v1
```

## Response Envelope

All endpoints return a consistent envelope:

### Success
```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8
  }
}
```

### Error
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description",
    "details": [
      { "field": "amountMinor", "message": "Must be a positive integer" }
    ]
  }
}
```

## HTTP Status Codes

| Code | Meaning |
|---|---|
| 200 | Success (GET, PUT, PATCH) |
| 201 | Created (POST) |
| 204 | No content (DELETE) |
| 400 | Bad request / validation error |
| 401 | Unauthenticated |
| 403 | Forbidden (insufficient permissions) |
| 404 | Resource not found |
| 409 | Conflict (duplicate) |
| 422 | Unprocessable entity |
| 429 | Rate limit exceeded |
| 500 | Internal server error |
| 503 | Service unavailable |

## Error Codes

| Code | HTTP | Description |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Request body/params failed Zod validation |
| `INVALID_INPUT` | 400 | General invalid input (e.g., NoSQL injection attempt) |
| `UNAUTHENTICATED` | 401 | Missing or invalid JWT |
| `FORBIDDEN` | 403 | Missing permission |
| `NOT_FOUND` | 404 | Resource does not exist |
| `CONFLICT` | 409 | Duplicate resource (e.g., phone already registered) |
| `MONEY_INVARIANT` | 422 | Minor-unit assertion failed |
| `RATE_LIMIT` | 429 | Too many requests |
| `INTERNAL_ERROR` | 500 | Unexpected server error |
| `DB_ERROR` | 500 | Database operation failed |

## Pagination

All list endpoints support:

| Query Param | Default | Description |
|---|---|---|
| `page` | 1 | Page number (1-indexed) |
| `limit` | 20 | Items per page (max: 100) |
| `sortBy` | varies | Field to sort by |
| `sortOrder` | `desc` | `asc` or `desc` |
| `q` | — | Search query |

## Health Endpoints

```
GET /health/live  → { status: 'ok' }
GET /health/ready → { status: 'ok', db: 'connected' }
```

## API Info

```
GET /api/v1 → { name: 'CableDesk CRM', version: '0.1.0' }
```

## Authentication (Phase 2)

```
POST /api/v1/auth/login
POST /api/v1/auth/logout
POST /api/v1/auth/refresh
POST /api/v1/auth/totp/setup
POST /api/v1/auth/totp/verify
```

**Auth cookies** (httpOnly, secure, sameSite=strict):
- `access_token`: JWT, 15 min
- `refresh_token`: JWT, 7 days

## Clients (Phase 3)

```
GET    /api/v1/clients
POST   /api/v1/clients
GET    /api/v1/clients/:id
PUT    /api/v1/clients/:id
DELETE /api/v1/clients/:id
POST   /api/v1/clients/:id/suspend
POST   /api/v1/clients/:id/reactivate
```

## Payments (Phase 4)

```
GET    /api/v1/payments
POST   /api/v1/payments
GET    /api/v1/payments/:id
DELETE /api/v1/payments/:id  (void — creates REVERSAL entries)
```

## Money Fields in Requests

Send major units from the client, API converts:

```json
// Request body
{ "amount": "500.00" }

// Stored as (after toMinor)
{ "amountMinor": 50000 }

// Response includes both
{
  "amountMinor": 50000,
  "amountDisplay": "₹500.00"
}
```
