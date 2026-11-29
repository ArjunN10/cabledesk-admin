# Money Rules

> **CRITICAL**: These rules apply to every agent, every file, every pull request.
> Any code that violates these rules MUST NOT be merged.

---

## Rule 1: Integer Minor Units Only

All monetary values MUST be stored, transmitted, and computed as **non-negative integers** representing **minor units** (paise for INR: 1 rupee = 100 paise).

```typescript
// ✅ CORRECT
const monthlyChargeMinor = 50000; // ₹500.00

// ❌ WRONG — will cause floating point errors
const monthlyChargeMajor = 500.00;
```

**Database**: Store as `Number` (Mongoose). Never use `Decimal128`.  
**API requests**: Accept major units from clients (e.g., `"500.00"`) and immediately convert with `toMinor()`.  
**API responses**: Return minor units in `data` and formatted strings in `display`.

---

## Rule 2: Always Assert at Boundaries

Call `assertMinorUnit(value, 'fieldName')` from `@cabledesk/shared` before:
- Storing any amount in the database
- Performing arithmetic
- Returning amounts from repository/service layer

```typescript
import { assertMinorUnit, add } from '@cabledesk/shared';

// ✅ CORRECT — assert before use
const amount = toMinor(parseFloat(body.amount));
assertMinorUnit(amount, 'amount');  // throws if float, negative, or unsafe
const newBalance = add(currentBalance, amount);  // add() asserts internally too

// ❌ WRONG — no assertion
const amount = body.amount * 100;
const newBalance = currentBalance + amount;
```

---

## Rule 3: Use Shared Money Functions

Always use functions from `@cabledesk/shared/money`:

| Function | Purpose |
|---|---|
| `toMinor(major)` | Convert 10.5 → 1050 |
| `fromMinor(minor)` | Convert 1050 → 10.5 (for display only) |
| `add(a, b)` | Add two minor-unit amounts |
| `sub(a, b)` | Subtract (a - b), both minor units |
| `format(minor, 'INR')` | Format for display: 1050 → "₹10.50" |
| `assertMinorUnit(v, field)` | Throw if not valid minor unit |

**Never** implement your own money arithmetic.

---

## Rule 4: No Floats in Database

MongoDB documents must NEVER contain float amounts:

```typescript
// ✅ CORRECT
{
  amountMinor: 50000,  // integer
  displayAmount: "₹500.00"  // string for display (optional, computed)
}

// ❌ WRONG
{
  amount: 500.00,       // float — precision loss possible
  amountCents: 50000.0  // still float
}
```

**Field naming**: always suffix monetary fields with `Minor` (e.g., `amountMinor`, `balanceMinor`, `chargeMinor`).

---

## Rule 5: Append-Only Ledger

The `LedgerEntry` collection is immutable:
- **NEVER** update a ledger entry
- **NEVER** delete a ledger entry
- To reverse a transaction: add a new `REVERSAL` entry and reference the original

```typescript
// ✅ CORRECT — reversal
await LedgerRepository.create({
  type: LedgerEntryType.REVERSAL,
  amountMinor: originalEntry.amountMinor,
  note: `Reversal of entry ${originalEntry._id}`,
  reversalOfId: originalEntry._id,
  ...
});

// ❌ WRONG — mutation
await LedgerEntry.deleteOne({ _id: entryId });
await LedgerEntry.updateOne({ _id: entryId }, { amountMinor: 0 });
```

---

## Rule 6: Transactions for All Money Operations

Every operation that modifies more than one document related to money MUST use a MongoDB session and transaction:

```typescript
const session = await mongoose.startSession();
session.startTransaction();
try {
  await PaymentRepository.create(paymentData, { session });
  await LedgerRepository.create(ledgerEntry, { session });
  await MonthlyDueRepository.updateStatus(dueId, 'PAID', { session });
  await WalletRepository.credit(clientId, overpaymentMinor, { session });
  await session.commitTransaction();
} catch (err) {
  await session.abortTransaction();
  throw err;
} finally {
  await session.endSession();
}
```

---

## Rule 7: Payment Allocation Order

When a payment is collected, allocate in this order:
1. **Oldest unpaid monthly dues first** (chronological, oldest UNPAID/PARTIAL)
2. **Partial dues get partially paid** (update `paidMinor`, status = `PARTIAL`)
3. **Overpayment** → credit client's wallet (status = `CREDIT_EXTRA_PAYMENT`)

```
Payment ₹1500 → Due Jan ₹500 (UNPAID) → Due Feb ₹500 (UNPAID) → Wallet ₹500
```

---

## Rule 8: Display vs Storage

Never mix display and storage formats:

```typescript
// Storage (database, internal computation)
const amountMinor = 50000; // integer paise

// Display (UI, API response displayField, PDF receipt)
const displayAmount = format(amountMinor, 'INR', 'en-IN'); // "₹500.00"
```

API response envelope pattern:
```json
{
  "amountMinor": 50000,
  "amountDisplay": "₹500.00"
}
```
