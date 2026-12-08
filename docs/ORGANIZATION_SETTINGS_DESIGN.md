# Organization Settings backend design

## Scope and current state

This document records the backend design and implementation decisions for persistent organization-wide settings in the existing single-organization MERN application. Current API contracts are authoritative in `API_CONTRACTS.md`; the former no-settings baseline below describes the state before implementation.

**Implementation decision applied later:** the backend implementation keeps approval Manager-only, so the proposed `approvalTiers` field and Admin approver behavior below are superseded and are not part of the implemented settings model. Expense maximum, submission enablement, receipt requirements, company details, and financial-year start month are implemented as described. The Manager-only single-decision workflow remains unchanged.

Before implementation, the backend had `User`, `Expense`, and `BillImageCleanup` models and no settings API. It now has an `OrganizationSettings` model and Admin-only GET/PATCH endpoints. The expense workflow remains USER-owned submission/edit/delete for pending expenses; only MANAGER can list the pending review queue and approve/reject. ADMIN still cannot approve. Each expense stores one reviewer and one final decision, not multiple approval events.

Expense amounts are positive numbers in stored units and have a hard application/model maximum of 10,000,000. Expenses have an optional `billImage` and optional `receiptNumber`; a receipt number is only a reference, not proof of purchase. Expense dates are date-only UTC and cannot be in the future. Reports group calendar years as calendar years. Financial-year reporting currently uses April–March UTC in AI insight/summary paths. The default configuration below preserves those behaviors.

## Proposed persistence model

Create one `OrganizationSettings` document with the fixed string `_id: "organization"`. The fixed key makes singleton uniqueness intrinsic to MongoDB and avoids a separate settings collection per tenant. Use Mongoose `timestamps: true`, `versionKey: false`, and strict nested schemas with `_id: false` for value groups.

| Path | Type | Default | Constraints and meaning |
| --- | --- | --- | --- |
| `_id` | String | `organization` | Fixed singleton key; never accepted from clients. |
| `companyDetails.companyName` | String | `""` | Trimmed; 2–160 characters when set. Empty default avoids inventing a legal/company name; Admin must fill it before treating the profile as complete. |
| `companyDetails.contactEmail` | String or null | `null` | Trimmed, valid email, maximum 254 characters; normalized lowercase. |
| `companyDetails.contactPhone` | String or null | `null` | Trimmed, maximum 30 characters; accept common international punctuation, and validate 7–15 digits rather than assuming a country code. |
| `expenseSubmission.enabled` | Boolean | `true` | When false, reject new expense submissions. Existing pending edits and the Manager review workflow remain available. |
| `expenseSubmission.maxAmount` | Number | `10,000,000` | Positive finite amount in existing stored units; may lower, but never exceed, the existing hard model/API maximum. Enforced on new submissions. |
| `receiptRequirements.requiredForAll` | Boolean | `false` | When true, require a bill image for every new expense submission. |
| `receiptRequirements.requiredAboveAmount` | Number or null | `null` | Positive finite amount up to the hard expense maximum; null disables the conditional rule. At or above this amount, require a bill image. |
| `financialYear.startMonth` | Number | `4` | Integer 1–12; April (4) is the default. Month values are calendar months (1 = January). |
| `revision` | Number | `1` | Increment on every successful PATCH for optimistic concurrency; never writable by clients. |
| `updatedBy` | ObjectId ref `User` or null | `null` | Set from authenticated Admin identity on PATCH, never from body. |
| `createdAt`, `updatedAt` | Date | Mongoose timestamps | Persistence metadata; `updatedAt` changes on PATCH. |

### Approval rules

Approval roles and thresholds are intentionally absent from Organization Settings. Existing Manager-only authorization, pending queue visibility, atomic PENDING-to-final-status transition, and single-decision review history remain unchanged. No Admin approval tiers or approval-policy snapshots are implemented.

## Defaults and compatibility

If no settings document exists, `GET` returns the effective defaults above without writing a document. The first PATCH creates the singleton with all default leaves and applies the submitted changes atomically. Alternatively, a controlled deployment seed may create the same default document before serving traffic; both paths must produce identical data.

Defaults preserve current behavior:

- Expense submissions stay enabled; amount ceiling remains 10,000,000.
- Receipts remain optional, including for older records. A receipt number alone does not satisfy a receipt requirement; only a stored `billImage` is evidence in the current model.
- All new expenses continue through the existing Manager-only review workflow. No approval role snapshot was added.
- Financial year remains April–March in UTC.
- Settings policy is enforced on new `POST /expenses` submissions. The existing pending update route is unchanged and does not currently apply the configured submission limit or receipt policy. Existing expenses and review decisions are not retroactively changed.

The singleton document should be initialized lazily or through deployment setup, not by exposing runtime secrets. Never store or return `MONGODB_URI`, JWT secrets, Admin setup secret, Cloudinary credentials, Gemini keys, model credentials, or other infrastructure configuration here.

## Proposed API contracts

Mount both endpoints at the requested paths under the existing `/api/v1` prefix. Responses use the existing `{ success, message, data }` envelope.

### `GET /api/v1/organization-settings`

- **Authentication:** active Bearer JWT required.
- **Authorization:** ADMIN only. MANAGER and USER receive 403; missing/invalid/expired token receives 401.
- **Behavior:** return persisted settings, or the effective defaults if the singleton does not exist. Read-only; no implicit initialization write.
- **Success:** 200.

Example:

```json
{
  "success": true,
  "message": "Organization settings retrieved.",
  "data": {
    "companyDetails": {
      "companyName": "Example Company",
      "contactEmail": "finance@example.invalid",
      "contactPhone": null
    },
    "expenseSubmission": { "enabled": true, "maxAmount": 10000000 },
    "receiptRequirements": { "requiredForAll": false, "requiredAboveAmount": null },
    "financialYear": { "startMonth": 4 },
    "revision": 1,
    "updatedBy": null,
    "createdAt": null,
    "updatedAt": null
  }
}
```

When persisted, `updatedBy` should be an allow-listed safe identity such as `{ "id", "fullName" }`, or null if no actor is available. Do not return a full User document.

### `PATCH /api/v1/organization-settings`

- **Authentication/authorization:** same as GET; ADMIN only.
- **Behavior:** partial update. Only supplied nested leaves change. Omitted fields remain unchanged. Increment `revision`, set `updatedBy` from `req.user.id`, and return the complete effective settings.
- **Success:** 200.

Example:

```json
{
  "companyDetails": {
    "companyName": "Example Company",
    "contactEmail": "finance@example.invalid",
    "contactPhone": "+1 212 555 0100"
  },
  "expenseSubmission": { "enabled": true, "maxAmount": 250000 },
  "receiptRequirements": { "requiredForAll": false, "requiredAboveAmount": 5000 },
  "financialYear": { "startMonth": 4 }
}
```

Partial update example:

```json
{
  "companyDetails": { "contactPhone": null },
  "expenseSubmission": { "enabled": false }
}
```

The endpoint has no client-supplied `_id`, `revision`, timestamps, or `updatedBy`; unknown properties are rejected.

### Error behavior

| Status | Cases |
| --- | --- |
| 400 | Malformed JSON; unknown fields; empty PATCH; invalid email/phone/amount/month; invalid cross-field threshold/maximum combination. Include safe Zod field paths using the existing validation error format. |
| 401 | Missing, malformed, expired, stale, or invalid Bearer token. |
| 403 | Authenticated MANAGER or USER attempts either endpoint. |
| 500 | Generic safe response for unexpected persistence failures, using the existing error handler. |

No 404 is expected for a missing settings document because GET returns effective defaults and PATCH creates the singleton. If persistence is unavailable, use the app’s existing database/503 handling where applicable; do not return secrets or raw database errors.

## Zod validation proposal

Use strict root and nested objects, and a partial nested shape for PATCH. Validate JSON numbers as numbers (do not coerce strings), and reject unknown keys at every level.

- `companyDetails.companyName`: trimmed string, 2–160 characters when provided. Since default is blank, GET may return `""` before setup; PATCH must not set blank.
- `contactEmail`: optional nullable string; when non-null, trim, validate email syntax, max 254, normalize lowercase. Null clears the value.
- `contactPhone`: optional nullable string; null clears it. When non-null, trim, max 30, allow `+`, digits, spaces, parentheses, dot, and hyphen, and require 7–15 digits. Do not force a country-specific format.
- `expenseSubmission.enabled`: optional boolean.
- `expenseSubmission.maxAmount`: optional finite positive number, maximum `MAX_EXPENSE_AMOUNT` (10,000,000).
- `receiptRequirements.requiredForAll`: optional boolean.
- `receiptRequirements.requiredAboveAmount`: optional nullable finite positive number, maximum 10,000,000. Null disables the threshold rule.
- `financialYear.startMonth`: optional integer from 1 through 12.
- Root PATCH: at least one setting leaf must be present. Reject empty nested groups and empty root object. Reject all internal metadata and infrastructure fields.

The backend should also validate the complete merged document after applying a partial patch. This guards against invalid combinations introduced by merging old and new values, not only invalid individual request fields.

Merged-settings checks should require `receiptRequirements.requiredAboveAmount <= expenseSubmission.maxAmount` when the threshold is non-null; otherwise the threshold could never be reached by a valid submission. The receipt rule is satisfied by a `billImage`; an optional receipt number does not count as proof.

## Authorization and data integrity rules

1. Attach `authenticateToken` and `authorizeRoles(ADMIN)` to both endpoints. Frontend route protection is not an API security boundary.
2. Derive `updatedBy` only from `req.user.id`; never accept ownership, role, approver identity, singleton key, revision, or timestamps from request bodies.
3. Use a fixed singleton key and unique `_id`; enforce strict schema and field allow-lists in both Zod and Mongoose.
4. Update only provided nested leaves, preserve omitted values, validate the merged result, and increment revision atomically. Avoid read-then-write lost updates; use atomic update semantics or an explicit revision precondition if concurrent Admin edits must be detected.
5. Apply `maxAmount` only as a lower configurable ceiling; the current hard maximum stays enforced in validators, models, analytics, and reports until separately and deliberately changed.
6. Do not treat `receiptNumber` as bill-image evidence. Enforce required image after multipart parsing and before persisting or uploading an expense. Avoid uploading an image that will fail the settings-dependent rule.
7. Preserve the existing Manager-only review route authorization and atomic PENDING-to-final-status transition. Settings do not assign approvers or alter expense status.
8. Return only settings data and safe updater identity. Never echo secrets, internal stack details, or full User documents.

## Integration impact

### Expense submission and editing

- `POST /expenses`: read effective settings, reject when disabled, enforce the configured maximum and bill-image rule, then create the expense. Settings errors fail closed; they must not allow a request when policy state cannot be read.
- `PATCH /expenses/:id`: existing owner and PENDING checks remain unchanged. The implemented settings integration does not apply the new submission rules to pending edits.
- The image is currently accepted via middleware and uploaded in the expense service after request validation. Integrate the image requirement before the upload side effect, and ensure rollback/cleanup remains correct if persistence fails.
- Existing categories, payment methods, non-future date validation, ownership, and PENDING-only update/delete rules remain unchanged. This design does not make category lists, future-date allowances, or expense age configurable.

### Approval workflow

The Manager-only workflow is preserved: Manager queue/details/approve/reject routes remain Manager-authorized, decision transitions remain pending-only, and Admin continues to receive 403 on decision routes. No approval threshold, role routing, or expense snapshot was introduced.

### Financial-year reporting

- Centralize financial-year boundary calculation using `financialYear.startMonth` and UTC. With the default 4, retain April 1 through March 31 and existing current-FY-to-date behavior.
- Define the configured year as the UTC calendar date at 00:00 on day 1 of `startMonth`, through (but excluding) the same start date in the next year. Its displayed end is the preceding calendar day. Current-FY-to-date ends at the current UTC date under existing date-only conventions.
- Update AI insight and Manager summary period calculations to use the setting. Review any cache keys/period facts so a settings change cannot reuse output computed under another financial-year boundary.
- Existing `/reports/monthly?year=` and `/reports/yearly?year=` currently mean calendar year; preserve that contract. If users need financial-year grouped reports, add an explicit `financialYear` filter/period contract rather than silently redefining `year`.
- Expense dates remain UTC date-only. Organization timezone is not included in this proposal; adding it would change date boundary behavior and needs separate scope.

## Implementation sequence

1. Confirmed company contact fields, stored amount units, bill-image receipt definition, maximum amount ceiling, and April default. Admin approval tiers were explicitly declined.
2. Implemented the `OrganizationSettings` singleton model, safe default projection, Admin-only GET/PATCH service and routes, strict validation, revision checks, and focused automated tests.
3. Integrated settings into new expense submissions before duplicate lookup and Cloudinary upload. The existing Manager-only approval workflow and pending expense edits remain unchanged.
4. Integrated configurable financial-year start month into AI insight and Manager-summary financial-year periods. Calendar-year monthly/yearly report contracts remain unchanged.
5. Updated API, schema, architecture, and this design documentation. Frontend settings UI remains out of scope.
6. Server tests, backend syntax checks, and frontend production build passed; no live API, database, Cloudinary, or Gemini operation was performed.

## Compatibility and known decisions

- Existing settings-less deployments continue using defaults, so current behavior is retained until an Admin changes policy.
- No Expense schema migration or approval snapshot is needed. All existing and new expenses continue to use the Manager-only review workflow.
- Submission enabled/maximum/receipt rules currently apply only to new expense submissions; pending updates are not blocked or revalidated by those new settings.
- Current total/category/monthly analytics use date filters/calendar years; current monthly/yearly report `year` is calendar-based. Only financial-year period helpers should become configurable unless a new contract is approved.
- Configurable amount limits have no currency semantics in the current data model. Expense amounts and setting thresholds use the same stored amount units; currency preference is not implemented.

## Verification

This document began as a design-only review. The subsequent backend implementation is described by the current API/schema documentation and source code. No Postman, live API, MongoDB, Cloudinary, or Gemini operations are part of that implementation work.
