# API contracts

All endpoints are versioned under `/api/v1`. JSON responses use `{ "success": boolean, "message": string, "data": object | null }`. Authentication uses `Authorization: Bearer <JWT>`. Employee responses use an allow-list and never include password hashes, token versions, or soft-delete metadata.

## Authentication

### `POST /api/v1/auth/bootstrap-admin`

One-time initialization. Requires the `ADMIN_SETUP_SECRET` header matching the `ADMIN_SETUP_SECRET` environment variable; configure a random secret of at least 32 UTF-8 bytes. Header names are case-insensitive. Body:

```json
{
  "fullName": "Finance Administrator",
  "email": "admin@company.com",
  "password": "SecurePassword123!",
  "employeeId": "EMP000",
  "department": "Finance",
  "designation": "Administrator"
}
```

Returns 201. Returns 401 for an incorrect setup secret, 409 after an Admin exists, 400 for invalid input, and 503 if bootstrap secret configuration is missing. The database unique index rejects concurrent attempts after one succeeds.

### `POST /api/v1/auth/login`

```json
{ "email": "admin@company.com", "password": "SecurePassword123!" }
```

Returns 200 with `{ "token": "...", "user": { ...safe profile... } }`. Invalid credentials and inactive accounts return the same 401 response. Login is limited to 10 attempts per IP per 15 minutes; excess attempts return 429. Passwords must be at least 12 characters and no more than 72 UTF-8 bytes.

### `GET /api/v1/auth/me`

Requires a valid Bearer token. Returns 200 and the current safe profile, or 401 when the token is invalid, expired, stale, or the account is inactive/deleted.

## Notifications

All notification endpoints require an active Bearer token. Every operation is scoped to the authenticated user; clients cannot supply a recipient ID. A notification for another user is indistinguishable from a missing notification and returns 404. The APIs return only notification ID, type, title, message, related expense ID, read timestamp, and creation timestamp.

### `GET /api/v1/notifications`

Query options: `page` (default 1), `limit` (default 20, maximum 100), and `unreadOnly` (`true` or `false`, default false). Unknown or malformed query fields return 400. Returns 200 with `{ notifications, pagination, unreadCount }`, ordered newest first. The unread count covers all unread notifications for that user, even when the current page is filtered.

```json
{
  "success": true,
  "message": "Notifications retrieved.",
  "data": {
    "notifications": [{
      "id": "6650a4e55c7f136950000001",
      "type": "EXPENSE_SUBMITTED",
      "title": "Expense submitted",
      "message": "A new expense is ready for review.",
      "relatedExpenseId": "6650a4e55c7f136950000002",
      "readAt": null,
      "createdAt": "2026-12-08T10:00:00.000Z"
    }],
    "pagination": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 },
    "unreadCount": 1
  }
}
```

### `GET /api/v1/notifications/unread-count`

Returns 200 with `{ "unreadCount": 1 }` for the authenticated user only.

### `PATCH /api/v1/notifications/:id/read`

Marks the authenticated user's notification as read and returns 200 with `{ notification }`. The operation is idempotent; an already-read owned notification returns its existing read timestamp. Malformed IDs return 400. Missing and other-user IDs both return 404.

### `PATCH /api/v1/notifications/read-all`

Marks all currently unread notifications for the authenticated user as read. Returns 200 with `{ "modifiedCount": number }`. No request body is required; non-empty bodies (including recipient or notification IDs) return 400. The same empty-body rule applies to `PATCH /api/v1/notifications/:id/read`.

Notification types are generated only by expense services: submissions alert the active Manager; approvals and rejections alert the expense owner. The event uses fixed server-owned title/message text and does not include expense descriptions or manager comments. Notification persistence is idempotent by recipient/type/expense. If notification storage fails after the expense operation has committed, the expense operation remains successful and a safe server diagnostic is logged; delivery is not retried by a durable outbox in this version.

## Global search

### `GET /api/v1/search`

Requires an active Bearer token for `ADMIN`, `MANAGER`, or `USER`. Query parameters are strict:

- `q`: required trimmed text, 2–100 characters.
- `types`: optional comma-separated subset of `employees`, `expenses`, and `reports`. It can narrow but never expand the caller's role permissions. Duplicate or unsupported types are rejected.
- `limit`: optional positive integer, default `5`, maximum `10` results per category.

Unknown fields, empty/short queries, malformed parameters, and limits outside the bounds return 400. Results are divided into all three category groups. Unrequested or role-prohibited categories contain an empty list and `hasMore: false`. Each group returns up to `limit` results and a `hasMore` flag; the service reads at most `limit + 1` records to determine that flag and does not run exact total counts.

```http
GET /api/v1/search?q=taxi&types=employees,expenses,reports&limit=5
```

Success returns 200 in the standard response envelope:

```json
{
  "success": true,
  "message": "Search results retrieved.",
  "data": {
    "query": "taxi",
    "groups": {
      "employees": { "items": [], "hasMore": false },
      "expenses": {
        "items": [{
          "type": "expense",
          "id": "6650a4e55c7f136950000001",
          "title": "Taxi to client meeting",
          "description": "TRAVEL · 6 Dec 2026 · PENDING",
          "href": "/employee/expenses/6650a4e55c7f136950000001"
        }],
        "hasMore": false
      },
      "reports": { "items": [], "hasMore": false }
    }
  }
}
```

Every result contains a discriminating `type`, `id`, `title`, short safe `description`, and role-appropriate internal `href`. A query with no matches returns 200 with empty groups.

Role and field scope:

- **ADMIN:** searches active, non-deleted USER and MANAGER accounts by name, email, department, or employee ID; searches organization-wide expenses by title/vendor; returns Admin report destinations. Employee suggestions expose only name, department, designation, and role. Expense suggestions exclude descriptions, vendor, amount, receipt data, and manager comments.
- **MANAGER:** searches active, non-deleted USER accounts by name, employee ID, department, or designation using only report-visible identity fields; searches organization-wide expenses by title/vendor as permitted by the existing Manager expense-list API; returns Manager report destinations. Suggestions do not expose employee email, phone, status, or internal account fields.
- **USER (Employee):** cannot search an employee directory; expense search is always scoped to `req.user.id`; report results are only personal expense analytics and personal expense destinations. Request parameters cannot supply an owner ID.

Employee and expense matches use escaped, case-insensitive substring matching. Reports are suggestions from a fixed role-filtered catalog, not searches over report data. No MongoDB document is returned directly. Missing/invalid authentication returns 401; unsupported roles return 403. This endpoint adds no database collection or schema changes.

## Employee management (Admin only)

All routes below require an active Admin Bearer token. Managers and Users receive 403. Employee creation has no public registration route.

### `POST /api/v1/users`

Creates a Manager or User, never an Admin. Example Manager:

```json
{
  "fullName": "Rahul Sharma",
  "email": "manager@company.com",
  "password": "SecurePassword123!",
  "employeeId": "EMP001",
  "department": "Finance",
  "designation": "Finance Manager",
  "role": "MANAGER"
}
```

Use `"role": "USER"` for a regular employee. Optional `phoneNumber` is accepted. Returns 201. Duplicate email, employee ID, or existing Manager returns 409. Extra fields, including a requested `ADMIN` role, return 400.

### `GET /api/v1/users`

Returns 200 with a paginated employee list. Query options: `page` (default 1, maximum 1,000,000), `limit` (default 20, maximum 100), `name`, `email`, `department`, `role`, and `search` (matches name, email, or department). Soft-deleted users are omitted.

### `GET /api/v1/users/:id`

Returns 200 with safe employee details, or 400 for a malformed ID / 404 when not found.

### `PATCH /api/v1/users/:id`

Updates one or more of `fullName`, `department`, `designation`, and `phoneNumber`. Role, email, employee ID, status, password, and internal fields cannot be changed here. Returns 200; invalid or prohibited fields return 400.

### `PATCH /api/v1/users/:id/status`

Body: `{ "status": "ACTIVE" }` or `{ "status": "INACTIVE" }`. Returns 200. An Admin cannot deactivate their own account or the only active Admin; the only active Manager cannot be deactivated (409). Status changes increment `tokenVersion`, invalidating existing JWTs. Reactivation requires a new login.

### `DELETE /api/v1/users/:id`

Soft-deletes regular `USER` accounts by setting `INACTIVE` and `deletedAt`, and increments `tokenVersion`. Returns 200. Admin and Manager deletion is rejected with 409; self-deletion is rejected with 400. The employee identity is retained for future audit/history references.

## Organization settings (Admin only)

Both endpoints require an active Admin Bearer token. Manager and User receive 403; missing or invalid authentication receives 401. Settings are stored as one singleton document. If it has not yet been created, GET returns effective defaults without writing a document.

### `GET /api/v1/organization-settings`

Returns 200 with the complete settings object and safe updater metadata. Defaults are: blank company name, null contact email/phone, submissions enabled, maximum amount 10,000,000, receipts optional, financial-year start month 4 (April), and revision 1. No environment variables or credentials are returned.

### `PATCH /api/v1/organization-settings`

Accepts a strict partial nested object. Omitted properties are unchanged; empty objects and an empty patch are rejected. Supported fields:

- `companyDetails.companyName`: trimmed, 2–160 characters.
- `companyDetails.contactEmail`: valid email, max 254 characters, normalized lowercase; null clears it.
- `companyDetails.contactPhone`: 7–15 digits with common phone punctuation, max 30 characters; null clears it.
- `expenseSubmission.enabled`: boolean; false blocks new submissions.
- `expenseSubmission.maxAmount`: finite positive number, at most 10,000,000. It can lower but not exceed the existing hard expense limit.
- `receiptRequirements.requiredForAll`: boolean.
- `receiptRequirements.requiredAboveAmount`: null or finite positive amount no greater than the hard limit or configured submission maximum. A receipt image is required when amount is greater than or equal to this threshold.
- `financialYear.startMonth`: integer 1–12. Default 4 means April–March, calculated in UTC.

Example:

```json
{
  "companyDetails": { "companyName": "Example Company", "contactEmail": "finance@example.invalid", "contactPhone": null },
  "expenseSubmission": { "enabled": true, "maxAmount": 250000 },
  "receiptRequirements": { "requiredForAll": false, "requiredAboveAmount": 5000 },
  "financialYear": { "startMonth": 4 }
}
```

Returns 200 with the complete saved settings, incremented `revision`, server-set `updatedBy`, and timestamps. Protected fields (`_id`, `revision`, `updatedBy`, timestamps), unknown fields, and infrastructure secrets are rejected with 400. A concurrent update conflict returns 409. Other validation failures return 400 with safe field paths. The default Manager-only, single-decision approval workflow is unchanged; approval roles are not configurable.

The `financial-year` period in AI insight and Manager summary reports uses `financialYear.startMonth`. Existing `/reports/monthly?year=` and `/reports/yearly?year=` contracts continue to mean calendar years; other reporting endpoints are unchanged.

## AI expense insights

### `GET /api/v1/ai/expense-insights`

Requires an active Bearer token and role `USER`, `MANAGER`, or `ADMIN`. The optional `period` query parameter accepts `current-month` (default), `previous-month`, `last-3-months`, `last-6-months`, or `financial-year`. Other values and extra query fields return 400. Period boundaries use UTC calendar dates. The current financial-year start month comes from Organization Settings (default April); comparison uses year-to-date dates from the prior financial year.

Data scope follows `expenseAnalyticsService.js`: a `USER` receives only their own records; `MANAGER` and `ADMIN` currently receive organization-wide records. The caller cannot provide a user ID or role to change scope. A separate per-user limiter allows five insight requests per 15 minutes. Results are advisory and read-only.

The response separates backend-calculated `facts` (status totals, category totals, monthly totals, and comparisons) from `aiInsights` (summary, observations, trends, human-review patterns, suggestions, and recommendations). Amounts are in stored amount units because the expense schema does not contain currency. If the selected and comparison periods contain no expenses, the server returns empty advisory lists without making a Gemini request. Gemini output is schema-validated; malformed output returns a safe 502 response. AI insights do not establish fraud or make approval decisions.

All AI endpoints validate after authentication/authorization and before rate limiting or generation. Each has a separate limit of five requests per authenticated user per 15 minutes. Identical concurrent work is coalesced in a server process. Successful insight output is cached for ten minutes by role, effective employee/organization scope, reporting period, and aggregate facts. Cache misses and failures are not cached; empty data skips generation. The cache and rate-limit counters are in-memory and worker-local.

### `POST /api/v1/ai/manager-summary`

Requires an active Bearer token and role `MANAGER` or `ADMIN`; `USER` receives 403. The strict body accepts only a `period` from the same supported list as expense insights (default `current-month`):

```json
{ "period": "last-3-months" }
```

Uses the existing UTC reporting ranges and the Organization Settings financial-year start month (default April). Identity, role, employee records, or report data cannot be supplied in the body. The service combines the existing financial-summary, monthly, employee, department, and category reporting services. The response contains backend-calculated `facts` (current/comparison status totals, period deltas, categories, months, departments, data availability, and an anonymous top employee-spending ranking) and schema-validated `aiSummary` fields: executive summary, overall and department observations, major categories, pending-review observations, unusual patterns for human review, savings opportunities, management recommendations, and limitations.

Employee names and IDs are removed before prompt construction. Figures are calculated by the backend and kept separate from generated prose; the AI prose is validated to avoid numerical claims and unsupported category names. Empty periods return zero facts plus explicit availability markers and do not call Gemini. A dedicated per-user limiter allows five requests per 15 minutes. Successful results are cached in memory for ten minutes by role and identical report facts. Summaries are advisory, do not make approval decisions, and do not establish fraud or misconduct.

Manager summary generation uses the same shared Gemini output ceiling and has an 800-token feature cap. Successful results are cached ten minutes by role, period, and identical aggregate facts; concurrent duplicates are coalesced. The endpoint has its own five-requests-per-user-per-15-minute limit. No raw employee records or names enter the Gemini prompt.

## Health and errors

`GET /api/v1/health` returns API status (`healthy` or `degraded`), server status (`running`), database status (`connected` or `disconnected`), and an ISO timestamp. HTTP 200 means the database is connected; HTTP 503 means it is unavailable. Unknown routes return 404. Validation errors return 400 with issue details in `data`; unique index conflicts return 409. Responses use the standard envelope in all cases.

## Expense submission

### `POST /api/v1/expenses`

Submit an expense using either the existing `application/json` request or `multipart/form-data`. The multipart form uses the same text fields and may include one file field named `billImage`. For multipart requests send `amount` as a decimal number string (for example `1250.50`); it is converted before the existing Zod schema validates it. Allowed image content is JPEG, PNG, or WebP, maximum 5 MB. The backend checks file signatures and does not trust the filename or MIME header. Image data is held in memory during validation and streamed to Cloudinary only after all expense text fields pass validation. Ownership and `PENDING` status remain server-controlled.

Before duplicate lookup or Cloudinary upload, the API reads Organization Settings. If submissions are disabled, it returns 403. An amount above `expenseSubmission.maxAmount` (which cannot exceed the existing 10,000,000 hard maximum) returns 400. If `receiptRequirements.requiredForAll` is true, or the amount is at least `requiredAboveAmount`, `billImage` is required and omission returns 400. The optional `receiptNumber` alone does not satisfy receipt evidence. Settings storage failures fail the request rather than bypassing policy.

Postman multipart fields:

| Key | Type | Example |
| --- | --- | --- |
| title | Text | Taxi to client meeting |
| category | Text | TRAVEL |
| amount | Text | 1250.50 |
| expenseDate | Text | 2026-12-06 |
| paymentMethod | Text | UPI |
| receiptNumber | Text | (optional) |
| billImage | File | receipt.jpg (optional) |

The API returns HTTP 201 with the normal expense response. `billImage` is either `null` or contains only the Cloudinary public ID, secure URL, and image format/dimensions/size. Unsupported or empty files and malformed multipart bodies return 400; files over 5 MB return 400. Upload/configuration failures return a generic service error and do not expose Cloudinary credentials.

Requires an active JWT for an employee with role `USER`. Admin and Manager tokens receive 403. The submitting employee is derived from the authenticated account; clients must not send ownership or review fields.

Request body:

```json
{
  "title": "Taxi to client meeting",
  "category": "TRAVEL",
  "amount": 1250.5,
  "expenseDate": "2026-12-06",
  "description": "Travel to the client office",
  "vendor": "City Cabs",
  "paymentMethod": "UPI",
  "receiptNumber": "RCPT-4821"
}
```

`title`, `category`, `amount`, `expenseDate`, and `paymentMethod` are required. Categories are `TRAVEL`, `HOTEL`, `FOOD`, `TRANSPORT`, `FUEL`, `COMMUNICATION`, `OFFICE_SUPPLIES`, and `OTHER`. Payment methods are `CASH`, `UPI`, `CREDIT_CARD`, `DEBIT_CARD`, `NET_BANKING`, and `OTHER`. Amount must be a finite positive JSON number no greater than 10,000,000. `expenseDate` must be a real `YYYY-MM-DD` calendar date no later than the current UTC date. Date-only values are parsed as midnight UTC and returned as a JavaScript `Date`.

Optional `description` is trimmed and limited to 1,000 characters; optional `vendor` is trimmed and limited to 160 characters. `receiptNumber` is trimmed; omitted, null, or blank values normalize to `null`, and no receipt is generated. The object is strict: unexpected properties—including `user`, `status`, `reviewedBy`, `reviewedAt`, `managerComment`, and `billImage`—are rejected. Ownership and review fields are server-controlled.

Duplicate detection is advisory. The API checks the same employee's valid expenses for the same UTC calendar date, amount, and category. If both expenses have a vendor, normalized vendor names must match or be sufficiently similar; when either vendor is absent, the matching core fields are enough. A match never rejects the submission. The success response always includes `data.duplicateWarning`: `null` when no match was found, or an object such as:

```json
{
  "code": "POTENTIAL_DUPLICATE",
  "message": "A similar expense already exists. You can still submit or update this expense.",
  "matchingExpenseCount": 1,
  "matchingExpenseIds": ["6650a4e55c7f136950000009"]
}
```

At most five matching expense IDs are included; `matchingExpenseCount` reports the total number of matches.

For an update, the expense being updated is excluded from matching. A duplicate-check database error is logged and does not block the expense operation; in that case `duplicateWarning` is `null`.

Success returns HTTP 201 in the standard envelope. The stored expense uses the authenticated employee as `user`, status `PENDING`, and null review fields. For example:

```json
{
  "success": true,
  "message": "Expense submitted for review.",
  "data": {
    "expense": {
      "id": "6650a4e55c7f136950000001",
      "user": "6650a4e55c7f136950000002",
      "title": "Taxi to client meeting",
      "category": "TRAVEL",
      "amount": 1250.5,
      "expenseDate": "2026-12-06T00:00:00.000Z",
      "paymentMethod": "UPI",
      "receiptNumber": null,
      "billImage": null,
      "status": "PENDING",
      "managerComment": null,
      "reviewedBy": null,
      "reviewedAt": null,
      "createdAt": "2026-12-07T09:00:00.000Z",
      "updatedAt": "2026-12-07T09:00:00.000Z"
    },
    "duplicateWarning": null
  }
}
```

Errors: 400 for invalid or unexpected fields, 401 for missing/invalid/expired/inactive-user authentication, 403 for roles other than `USER`, and 500 for an unexpected server or persistence failure. Internal error details are logged server-side and not returned to clients.

## Expense analytics

All analytics endpoints require an active JWT. `USER` results are scoped to the authenticated employee from the token. `MANAGER` and `ADMIN` see organization-wide results. Query parameters are strict; unknown fields are rejected. Date filters use valid UTC `YYYY-MM-DD` calendar dates and include both requested calendar dates.

### `GET /api/v1/expenses/analytics/summary`

Available to `USER`, `MANAGER`, and `ADMIN`. Optional query parameters: `startDate`, `endDate`. Returns counts and amounts by status, overall total, and average amount. An empty result returns zeros.

```json
{
  "success": true,
  "message": "Expense summary retrieved.",
  "data": {
    "totalExpenseCount": 3,
    "totalExpenseAmount": 450,
    "pendingExpenseCount": 1,
    "pendingExpenseAmount": 100,
    "approvedExpenseCount": 1,
    "approvedExpenseAmount": 200,
    "rejectedExpenseCount": 1,
    "rejectedExpenseAmount": 150,
    "averageExpenseAmount": 150
  }
}
```

### `GET /api/v1/expenses/analytics/categories`

Available to `USER`, `MANAGER`, and `ADMIN`. Optional query parameters: `startDate`, `endDate`. Every configured category is returned, including zero-count categories. Percentages are zero when total expense amount is zero.

```json
{
  "success": true,
  "message": "Expense category analytics retrieved.",
  "data": {
    "totalExpenseAmount": 450,
    "categories": [
      { "category": "TRAVEL", "expenseCount": 2, "totalAmount": 300, "percentageOfTotal": 66.67 },
      { "category": "FOOD", "expenseCount": 1, "totalAmount": 150, "percentageOfTotal": 33.33 },
      { "category": "HOTEL", "expenseCount": 0, "totalAmount": 0, "percentageOfTotal": 0 }
    ]
  }
}
```

The actual response includes all configured categories, not only those shown in this abbreviated example.

### `GET /api/v1/expenses/analytics/monthly`

Available to `USER`, `MANAGER`, and `ADMIN`. Optional query parameter: `year` (four-digit year from 1900 through 9999). Without it, the current UTC calendar year is used. The response contains all 12 months, with zero values for months without expenses.

```json
{
  "success": true,
  "message": "Monthly expense analytics retrieved.",
  "data": {
    "year": 2026,
    "months": [
      { "month": 1, "monthName": "January", "year": 2026, "totalExpenseCount": 2, "totalExpenseAmount": 300, "pendingAmount": 100, "approvedAmount": 200, "rejectedAmount": 0 },
      { "month": 2, "monthName": "February", "year": 2026, "totalExpenseCount": 0, "totalExpenseAmount": 0, "pendingAmount": 0, "approvedAmount": 0, "rejectedAmount": 0 }
    ]
  }
}
```

The actual response includes all 12 months, not only those shown in this abbreviated example.

## AI travel expense estimator

### `POST /api/v1/ai/expense-estimate`

Requires an active Bearer token for `USER`, `MANAGER`, or `ADMIN`. Requests are limited to five per authenticated user per 15 minutes. The body is strict JSON; unknown fields are rejected.

```json
{
  "originCity": "Jaipur",
  "destinationCity": "Mumbai",
  "startDate": "2027-03-10",
  "endDate": "2027-03-12",
  "travellers": 2,
  "hotelCategory": "Standard",
  "travelMode": "Train",
  "currency": "INR"
}
```

City names are 2–80 characters. Dates must be valid `YYYY-MM-DD` dates, the end must be after the start, and trips may not exceed 90 nights. `travellers` is an integer from 1 to 20. Hotel categories are `Budget`, `Standard`, `Premium`, and `Luxury`; travel modes are `Train`, `Bus`, `Flight`, `Car`, and `Other`. `currency` must be a recognized three-letter currency code.

Success returns HTTP 200 in the standard response envelope. `data` contains `currency`, `tripDetails` (including nights and days), `accommodationEstimate`, `transportEstimate` and its itemized breakdown, `foodEstimate`, `localTransportEstimate`, `miscellaneousEstimate`, `minimumTotal`, `typicalTotal`, `maximumTotal`, `suggestions`, `assumptions`, and `disclaimer`. Every cost range has `minimum`, `typical`, and `maximum` values. Amounts must be finite, non-negative, ordered, and reconcile across component and total values.

The estimate is approximate planning guidance only. It is not based on live hotel availability, live transport prices, or verified quotations; actual costs depend on booking dates, availability, and local prices. The endpoint does not create expenses or make approval decisions. Invalid input returns 400, missing or invalid authentication returns 401, disallowed access returns 403, Gemini/configuration or malformed model output errors use safe 502/503 responses, and rate/quota limits return 429.

The estimator has a 900-token output cap. Successful estimates are cached for five minutes using the authenticated role and user ID plus normalized trip data; concurrent identical requests for that user are coalesced. Failed generations are not cached and are not automatically retried. The server-wide prompt ceiling is 30,000 characters by default. Provider failures map to safe messages (authentication, unavailable model/provider, quota/rate limit, timeout, secure connection, and network); raw provider messages, keys, prompts, and stacks are not included in client responses.

### Gemini server configuration

The Gemini Developer API is configured only on the server through `GEMINI_API_KEY` and optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). Optional `GEMINI_MAX_OUTPUT_TOKENS` defaults to 1,024 (allowed 1–8,192); `GEMINI_MAX_PROMPT_CHARACTERS` defaults to 30,000 (allowed 1,000–100,000). Feature-level output limits remain lower than the global ceiling. Missing API configuration does not prevent server startup; AI requests receive a controlled 503. Provider quota and free-tier availability are subject to Google's model/account/region limits. The in-memory caches and user limits do not coordinate across server instances.

### `GET /api/v1/expenses/analytics/employees`

Available to `ADMIN` and `MANAGER` only; `USER` receives 403. Optional query parameters: `employeeId`, `startDate`, `endDate`, `page` (default `1`, maximum `1,000,000`), and `limit` (default `20`, maximum `100`). Unknown employee IDs return an empty page. Each result contains only employee ID/name and aggregated expense totals; account credentials and other private profile fields are not returned.

```json
{
  "success": true,
  "message": "Employee expense analytics retrieved.",
  "data": {
    "employees": [
      { "employeeId": "EMP001", "employeeName": "Rahul Sharma", "totalExpenseCount": 3, "totalExpenseAmount": 450, "pendingAmount": 100, "approvedAmount": 200, "rejectedAmount": 150 }
    ],
    "pagination": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 }
  }
}
```

Analytics aggregate only records with valid owner IDs, non-empty titles, configured categories/payment methods/statuses, positive in-range amounts, and valid BSON dates. Date-range queries are inclusive by calendar day. Aggregation failures follow the standard centralized 500 response.

## Expense reports

### `GET /api/v1/reports/expenses`

Available only to authenticated `ADMIN` and `MANAGER` accounts. `USER` receives 403. No client-supplied identity is used for authorization; this is an organization-wide report.

Optional strict query parameters:

- `startDate`, `endDate`: valid `YYYY-MM-DD` calendar dates, inclusive by UTC day and applied to `expenseDate`. If both are supplied, start must be on or before end.
- `employeeId`: exact employee ID, trimmed and limited to 1–50 characters.
- `department`: exact department, trimmed and limited to 1–100 characters.
- `category`: one of `TRAVEL`, `HOTEL`, `FOOD`, `TRANSPORT`, `FUEL`, `COMMUNICATION`, `OFFICE_SUPPLIES`, or `OTHER`.
- `status`: `PENDING`, `APPROVED`, or `REJECTED`.
- `page`: positive integer, default `1`.
- `limit`: positive integer, default `20`, maximum `100`.

Unknown parameters, arbitrary MongoDB filters, invalid dates, invalid enum values, and invalid pagination return 400. Results include only valid expense records with an existing, non-deleted employee account. The employee filter and all other filters apply identically to both the page and report summary. Expenses are sorted newest submission first, with ID as a stable tie-breaker. Pagination metadata contains `page`, `limit`, `totalItems`, and `totalPages`. The summary covers the entire filtered dataset, regardless of the selected page, and reports total count/amount plus count/amount for each status. An empty report returns an empty list and all-zero summary and pagination totals. Employee details and bill images use safe allow-lists; credentials and Cloudinary public IDs are excluded.

Example response:

```json
{
  "success": true,
  "message": "Expense report retrieved.",
  "data": {
    "expenses": [
      {
        "expenseId": "6650a4e55c7f136950000001",
        "title": "Taxi to client meeting",
        "category": "TRAVEL",
        "amount": 1250.5,
        "expenseDate": "2026-12-06T00:00:00.000Z",
        "description": "Travel to the client office",
        "vendor": "City Cabs",
        "paymentMethod": "UPI",
        "receiptNumber": "RCPT-4821",
        "billImage": {
          "secureUrl": "https://res.cloudinary.com/example/image/upload/receipt.jpg",
          "metadata": { "format": "jpg", "width": 1200, "height": 800, "bytes": 245678 }
        },
        "status": "PENDING",
        "submittedAt": "2026-12-07T09:00:00.000Z",
        "managerComment": null,
        "reviewedAt": null,
        "employee": {
          "fullName": "Rahul Sharma",
          "employeeId": "EMP001",
          "department": "Finance",
          "designation": "Analyst"
        }
      }
    ],
    "summary": {
      "totalExpenseCount": 3,
      "totalExpenseAmount": 4500,
      "pendingExpenseCount": 1,
      "pendingExpenseAmount": 1250.5,
      "approvedExpenseCount": 1,
      "approvedExpenseAmount": 3000,
      "rejectedExpenseCount": 1,
      "rejectedExpenseAmount": 249.5
    },
    "pagination": { "page": 1, "limit": 20, "totalItems": 3, "totalPages": 1 }
  }
}
```

Errors: 400 for invalid or unknown query parameters, 401 for missing or invalid authentication, 403 for roles other than `ADMIN` or `MANAGER`, and 500 for unexpected server or aggregation errors.

### `GET /api/v1/reports/employees`

Available only to authenticated `ADMIN` and `MANAGER` accounts; `USER` receives 403. Client-supplied requesting-user identity is not used. This report includes regular `USER` employee accounts that have not been soft-deleted, including inactive accounts, so employees with no expenses in the selected period remain visible with zero statistics.

Optional strict query parameters:

- `startDate`, `endDate`: valid `YYYY-MM-DD` calendar dates applied inclusively to `expenseDate` in UTC. If both are provided, start must be on or before end.
- `department`: exact department name, trimmed and limited to 1–100 characters.
- `employeeId`: exact employee ID, trimmed and limited to 1–50 characters.
- `page`: positive integer, default `1`.
- `limit`: positive integer, default `20`, maximum `100`.
- `sortBy`: `totalAmount`, `totalCount`, or `employeeName`; default `totalAmount`.
- `sortOrder`: `asc` or `desc`; default `desc`.

Unknown parameters, invalid dates, reversed date ranges, and invalid pagination or sorting return 400. Aggregation begins with matching employee accounts and looks up only valid expenses in the date range, preserving employees whose lookup has no matching expenses. Count/amount totals for every status are calculated in MongoDB. Pagination totals are counted before the page is sliced. Employee objects use an explicit safe projection and contain only full name, employee ID, department, and designation.

Example response:

```json
{
  "success": true,
  "message": "Employee-wise report retrieved.",
  "data": {
    "employees": [
      {
        "employee": {
          "fullName": "Rahul Sharma",
          "employeeId": "EMP001",
          "department": "Finance",
          "designation": "Analyst"
        },
        "totalExpenseCount": 5,
        "totalExpenseAmount": 12500,
        "pendingExpenseCount": 2,
        "pendingExpenseAmount": 4000,
        "approvedExpenseCount": 2,
        "approvedExpenseAmount": 6000,
        "rejectedExpenseCount": 1,
        "rejectedExpenseAmount": 2500
      }
    ],
    "pagination": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 }
  }
}
```

An empty employee result returns `employees: []` and zero pagination totals. Errors: 400 for invalid or unknown query parameters, 401 for missing or invalid authentication, and 403 for roles other than `ADMIN` or `MANAGER`.

### `GET /api/v1/reports/departments`

Available only to authenticated `ADMIN` and `MANAGER` accounts; `USER` receives 403. The report groups non-deleted regular `USER` employee accounts, including inactive accounts, by exact department name. Optional query parameters are `startDate` and `endDate` (valid `YYYY-MM-DD`, inclusive UTC dates applied to `expenseDate`), `department` (trimmed exact name, 1–100 characters), `category` (`TRAVEL`, `HOTEL`, `FOOD`, `TRANSPORT`, `FUEL`, `COMMUNICATION`, `OFFICE_SUPPLIES`, `OTHER`), `status` (`PENDING`, `APPROVED`, `REJECTED`), `page` (default `1`), `limit` (default `20`, maximum `100`), `sortBy` (`totalAmount`, `totalCount`, or `department`, default `totalAmount`), and `sortOrder` (`asc` or `desc`, default `desc`). Unknown parameters, invalid values, malformed calendar dates, and reversed ranges return 400.

Employee counts are grouped before joining expenses, so each eligible employee is counted once regardless of expense volume. Expense date/category/status filters apply to expense totals only and do not change employee counts. Departments with eligible employees but no matching expenses remain in the response with zero expense totals. Sorting and pagination happen after department totals are calculated; `totalItems` counts departments before pagination. Empty results return `departments: []` and zero pagination totals. The report returns no employee account fields.

Example response:

```json
{
  "success": true,
  "message": "Department-wise report retrieved.",
  "data": {
    "departments": [
      {
        "department": "Finance",
        "employeeCount": 10,
        "totalExpenseCount": 25,
        "totalExpenseAmount": 75000,
        "pendingExpenseCount": 5,
        "pendingExpenseAmount": 15000,
        "approvedExpenseCount": 15,
        "approvedExpenseAmount": 50000,
        "rejectedExpenseCount": 5,
        "rejectedExpenseAmount": 10000
      }
    ],
    "pagination": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 }
  }
}
```

Errors: 400 for invalid or unknown query parameters, 401 for missing or invalid authentication, and 403 for roles other than `ADMIN` or `MANAGER`.

### `GET /api/v1/reports/monthly`

Available only to authenticated `ADMIN` and `MANAGER`; `USER` receives 403. Optional filters: `year` (four-digit year from 1900 through 9999), `startDate`, `endDate` (valid `YYYY-MM-DD`, inclusive UTC calendar dates on `expenseDate`), exact trimmed `department` (1–100 characters), exact trimmed `employeeId` (1–50 characters), `category` (a configured expense category), and `status` (`PENDING`, `APPROVED`, or `REJECTED`). Unknown parameters, invalid values, malformed dates, and reversed ranges return 400.

`year` cannot be combined with either date bound; such a combination returns 400. A `year` query returns all 12 months of that year, including zero months. With both date bounds and no year, the report returns only calendar months from the start month through the end month (inclusive), with zero-filled months; expense totals within each month still honor the exact date bounds. With no year and no complete date range, only months represented by matching expenses are returned. Periods are grouped by `expenseDate` in UTC, not submission date. All status counts and amounts reflect the applied filters.

Example selected-year response:

```json
{
  "success": true,
  "message": "Monthly expense report retrieved.",
  "data": {
    "year": 2026,
    "months": [
      {
        "year": 2026,
        "month": 1,
        "monthName": "January",
        "totalExpenseCount": 0,
        "totalExpenseAmount": 0,
        "pendingExpenseCount": 0,
        "pendingExpenseAmount": 0,
        "approvedExpenseCount": 0,
        "approvedExpenseAmount": 0,
        "rejectedExpenseCount": 0,
        "rejectedExpenseAmount": 0
      },
      {
        "year": 2026,
        "month": 2,
        "monthName": "February",
        "totalExpenseCount": 2,
        "totalExpenseAmount": 700,
        "pendingExpenseCount": 1,
        "pendingExpenseAmount": 200,
        "approvedExpenseCount": 1,
        "approvedExpenseAmount": 500,
        "rejectedExpenseCount": 0,
        "rejectedExpenseAmount": 0
      }
    ]
  }
}
```

The actual response includes all 12 months for a selected year.

### `GET /api/v1/reports/yearly`

Available only to authenticated `ADMIN` and `MANAGER`; `USER` receives 403. It accepts the same filters and validation rules as the monthly report. `year` cannot be combined with `startDate` or `endDate`; when supplied alone it returns that year, including zero totals if there are no matching expenses. If both date bounds are supplied, all calendar years from the start year through the end year are returned, including zero years, while expenses are filtered to the exact inclusive date range. With no year or complete date range, only years represented by matching expenses are returned. Results are chronological and group by UTC `expenseDate`.

Example response:

```json
{
  "success": true,
  "message": "Yearly expense report retrieved.",
  "data": {
    "years": [
      {
        "year": 2025,
        "totalExpenseCount": 10,
        "totalExpenseAmount": 25000,
        "pendingExpenseCount": 2,
        "pendingExpenseAmount": 5000,
        "approvedExpenseCount": 6,
        "approvedExpenseAmount": 17000,
        "rejectedExpenseCount": 2,
        "rejectedExpenseAmount": 3000
      }
    ]
  }
}
```

Both endpoints return 400 for invalid/unknown query parameters, 401 for missing or invalid authentication, and 403 for roles other than `ADMIN` or `MANAGER`.

### `GET /api/v1/reports/financial-summary`

Available only to authenticated `ADMIN` and `MANAGER` accounts. `USER` receives 403. Authorization uses the identity and role from the authenticated request; client identity parameters are not accepted.

Optional query parameters are `startDate`, `endDate`, `department`, `employeeId`, `category`, and `status`. Dates must be real `YYYY-MM-DD` calendar dates and are applied inclusively to `expenseDate` using UTC day boundaries. If both dates are supplied, `startDate` must not be later than `endDate`. Department and employee ID are exact, trimmed matches. Category and status must match the existing expense enums. Unknown parameters are rejected. With no filters, the report covers all matching available expense history.

The service applies all filters before a MongoDB aggregation calculates the complete overall and status totals. It joins only eligible regular employee accounts and uses a safe identity projection. Approval, rejection, and pending percentages are each `status count / total expense count * 100`, rounded to two decimal places; all percentages are zero when the filtered total count is zero. Average, highest, and lowest amounts are zero for an empty result. Approved spending includes only `APPROVED` expenses.

Example response:

```json
{
  "success": true,
  "message": "Financial summary retrieved.",
  "data": {
    "overall": {
      "totalExpenseCount": 100,
      "totalExpenseAmount": 500000,
      "averageExpenseAmount": 5000,
      "highestExpenseAmount": 25000,
      "lowestExpenseAmount": 500
    },
    "statusSummary": {
      "pending": { "count": 20, "amount": 100000, "percentage": 20 },
      "approved": { "count": 65, "amount": 350000, "percentage": 65 },
      "rejected": { "count": 15, "amount": 50000, "percentage": 15 }
    },
    "financialMetrics": {
      "pendingAmount": 100000,
      "approvedAmount": 350000,
      "rejectedAmount": 50000
    },
    "filters": {
      "startDate": null,
      "endDate": null,
      "department": null,
      "employeeId": null,
      "category": null,
      "status": null
    }
  }
}
```

Invalid dates, reversed date ranges, enum values, and unknown parameters return 400. Missing or invalid authentication returns 401; authenticated `USER` accounts receive 403.

### Expense report exports

`GET /api/v1/reports/expenses/export/csv` downloads a CSV file, and `GET /api/v1/reports/expenses/export/excel` downloads an XLSX workbook. Both require authentication and allow only `ADMIN` and `MANAGER`; `USER` receives 403.

Both endpoints accept the same filters as the expense report: `startDate`, `endDate`, `employeeId`, `department`, `category`, and `status`. Date bounds are inclusive UTC calendar days applied to `expenseDate`; start must be on or before end. Employee ID, department, category, and status are validated against existing conventions. Unknown parameters are rejected. Pagination parameters are not accepted: exports contain the complete filtered result set.

The CSV columns are Expense ID, Employee name, Employee ID, Department, Designation, Expense title, Category, Amount, Expense date, Vendor, Payment method, Receipt number, Status, Description, Manager comment, Submitted date, Reviewed date, and Bill image URL. Values are properly quoted and escaped; text that could be interpreted as a spreadsheet formula is prefixed with an apostrophe. Excel uses the same columns in an `Expense Report` worksheet, with formatted headers, widths, amount and date formats. User text is emitted as inline text cells, never formulas. Bill URLs are included as plain cell values; images are not embedded. Only safe employee fields and the bill secure URL are exported.

Exports are buffered in memory and limited to 10,000 rows to bound resource use. If the filtered result exceeds this limit, the request fails with 413 and no partial export is returned; narrow the filters and retry. Empty results produce a file with the full header row and no data rows. Export-generation errors use centralized error handling.

Example requests:

```http
GET /api/v1/reports/expenses/export/csv?startDate=2026-12-01&endDate=2026-12-07&department=Finance
GET /api/v1/reports/expenses/export/excel?employeeId=SFT-EMP-001&status=APPROVED
```

Invalid or unknown filters return 400, missing or invalid authentication returns 401, and authenticated `USER` accounts receive 403. Oversized results return 413.

## Expense retrieval

### `GET /api/v1/expenses/my/review-status`

Available only to an authenticated `USER`; `MANAGER` and `ADMIN` receive 403. The employee is always derived from the authenticated JWT account. Client-supplied `userId` or `employeeId` parameters are not accepted, and results contain only expenses owned by that account.

Optional strict query parameters:

- `status`: `PENDING`, `APPROVED`, or `REJECTED`.
- `startDate`, `endDate`: valid `YYYY-MM-DD` dates applied inclusively to `expenseDate` using UTC calendar days. If both are supplied, start must be on or before end. As with the existing expense date filters, valid future dates are accepted and normally yield no matching expenses.
- `page`: positive integer, default `1`.
- `limit`: positive integer, default `20`, maximum `100`.

Results are sorted by latest submission first, with expense ID as a stable tie-breaker. The response contains `expenses` and `pagination` (`page`, `limit`, `totalItems`, `totalPages`). Empty results return `expenses: []`, `totalItems: 0`, and `totalPages: 0`. Bill images include only the secure URL and safe metadata; Cloudinary public IDs and account secrets are excluded. Pending expenses return null `managerComment` and `reviewedAt`; approved expenses return their review timestamp and current approval comment value (normally null); rejected expenses include the manager comment.

Example response with pending, approved, and rejected expenses:

```json
{
  "success": true,
  "message": "Expense review statuses retrieved.",
  "data": {
    "expenses": [
      {
        "id": "6650a4e55c7f136950000001",
        "title": "Taxi to client meeting",
        "category": "TRAVEL",
        "amount": 1250.5,
        "expenseDate": "2026-12-06T00:00:00.000Z",
        "vendor": "City Cabs",
        "paymentMethod": "UPI",
        "receiptNumber": "RCPT-4821",
        "billImage": {
          "secureUrl": "https://res.cloudinary.com/example/image/upload/receipt.jpg",
          "metadata": { "format": "jpg", "width": 1200, "height": 800, "bytes": 245678 }
        },
        "submittedAt": "2026-12-07T09:00:00.000Z",
        "status": "PENDING",
        "managerComment": null,
        "reviewedAt": null
      },
      {
        "id": "6650a4e55c7f136950000002",
        "title": "Hotel stay",
        "category": "HOTEL",
        "amount": 3000,
        "expenseDate": "2026-12-04T00:00:00.000Z",
        "vendor": "City Hotel",
        "paymentMethod": "CREDIT_CARD",
        "receiptNumber": null,
        "billImage": null,
        "submittedAt": "2026-12-06T12:00:00.000Z",
        "status": "APPROVED",
        "managerComment": null,
        "reviewedAt": "2026-12-07T10:00:00.000Z"
      },
      {
        "id": "6650a4e55c7f136950000003",
        "title": "Office supplies",
        "category": "OFFICE_SUPPLIES",
        "amount": 450,
        "expenseDate": "2026-12-03T00:00:00.000Z",
        "vendor": "Stationery Store",
        "paymentMethod": "CASH",
        "receiptNumber": "R-14",
        "billImage": null,
        "submittedAt": "2026-12-05T08:00:00.000Z",
        "status": "REJECTED",
        "managerComment": "Receipt is missing required details.",
        "reviewedAt": "2026-12-06T09:00:00.000Z"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "totalItems": 3, "totalPages": 1 }
  }
}
```

Errors: 400 for invalid status, dates, date range, pagination, or unknown query parameters; 401 for missing or invalid authentication; and 403 for `MANAGER`, `ADMIN`, or any role other than `USER`.

### `GET /api/v1/expenses/:expenseId/review-history`

Requires an active Bearer token. `USER` may view only an expense they own; an attempt to view another employee's expense returns 404. `MANAGER` and `ADMIN` may view any employee's expense. The `expenseId` path parameter must be a valid 24-character MongoDB ObjectId. Employee and reviewer objects expose only full name, employee ID, department, and designation. A missing employee relationship returns 404; an unavailable reviewer is returned as `reviewedBy: null` for the stored event.

This is a read-only representation of the review data currently stored on the Expense document. The model keeps only the latest decision in `status`, `reviewedBy`, `reviewedAt`, and `managerComment`; this API does not claim to provide multiple past decisions. A `PENDING` expense with no review decision returns an empty `reviewHistory` array. An `APPROVED` expense returns one approval event; a `REJECTED` expense returns one rejection event with its manager comment.

Pending response example:

```json
{
  "success": true,
  "message": "Expense review history retrieved.",
  "data": {
    "expenseId": "6650a4e55c7f136950000001",
    "title": "Taxi to client meeting",
    "status": "PENDING",
    "submittedAt": "2026-12-07T09:00:00.000Z",
    "employee": {
      "fullName": "Rahul Sharma",
      "employeeId": "EMP001",
      "department": "Finance",
      "designation": "Analyst"
    },
    "reviewHistory": []
  }
}
```

Approved response example:

```json
{
  "success": true,
  "message": "Expense review history retrieved.",
  "data": {
    "expenseId": "6650a4e55c7f136950000001",
    "title": "Taxi to client meeting",
    "status": "APPROVED",
    "submittedAt": "2026-12-07T09:00:00.000Z",
    "employee": {
      "fullName": "Rahul Sharma",
      "employeeId": "EMP001",
      "department": "Finance",
      "designation": "Analyst"
    },
    "reviewHistory": [
      {
        "action": "APPROVED",
        "reviewedBy": {
          "fullName": "Priya Manager",
          "employeeId": "MGR001",
          "department": "Finance",
          "designation": "Manager"
        },
        "reviewedAt": "2026-12-07T10:00:00.000Z"
      }
    ]
  }
}
```

Rejected response example:

```json
{
  "success": true,
  "message": "Expense review history retrieved.",
  "data": {
    "expenseId": "6650a4e55c7f136950000001",
    "title": "Taxi to client meeting",
    "status": "REJECTED",
    "submittedAt": "2026-12-07T09:00:00.000Z",
    "employee": {
      "fullName": "Rahul Sharma",
      "employeeId": "EMP001",
      "department": "Finance",
      "designation": "Analyst"
    },
    "reviewHistory": [
      {
        "action": "REJECTED",
        "reviewedBy": {
          "fullName": "Priya Manager",
          "employeeId": "MGR001",
          "department": "Finance",
          "designation": "Manager"
        },
        "reviewedAt": "2026-12-07T10:00:00.000Z",
        "managerComment": "Receipt is missing required details."
      }
    ]
  }
}
```

Errors: 400 for a malformed expense ID, 401 for missing or invalid authentication, 403 for unsupported roles, and 404 when the expense is missing, belongs to another user making the request, or its employee account is unavailable.

### `GET /api/v1/expenses/review/:expenseId`

Manager-only expense details for review. Requires an active Bearer token with role `MANAGER`; `USER` and `ADMIN` receive 403. The `expenseId` path parameter must be a valid 24-character MongoDB ObjectId; malformed IDs return 400. Any existing status (`PENDING`, `APPROVED`, or `REJECTED`) may be viewed. This is read-only and does not change expense data.

Returns HTTP 200 with `data.expense` containing the expense ID, title, category, amount, expense date, description, vendor, payment method, receipt number, bill image secure URL and metadata, status, submission date, manager comment, reviewer ID, review date, and safe employee details (full name, employee ID, department, designation). Passwords, token information, and other private employee fields are excluded. Returns 404 when the expense does not exist or its employee account is unavailable (including a soft-deleted employee), and 401 for missing or invalid authentication.

Example:

```json
{
  "success": true,
  "message": "Expense review details retrieved.",
  "data": {
    "expense": {
      "expenseId": "6650a4e55c7f136950000001",
      "title": "Taxi to client meeting",
      "category": "TRAVEL",
      "amount": 1250.5,
      "expenseDate": "2026-12-06T00:00:00.000Z",
      "description": "Travel to the client office",
      "vendor": "City Cabs",
      "paymentMethod": "UPI",
      "receiptNumber": "RCPT-4821",
      "billImage": {
        "secureUrl": "https://res.cloudinary.com/example/image/upload/receipt.jpg",
        "metadata": { "format": "jpg", "width": 1200, "height": 800, "bytes": 245678 }
      },
      "status": "PENDING",
      "submittedAt": "2026-12-07T09:00:00.000Z",
      "managerComment": null,
      "reviewedBy": null,
      "reviewedAt": null,
      "employee": {
        "fullName": "Rahul Sharma",
        "employeeId": "EMP001",
        "department": "Finance",
        "designation": "Analyst"
      }
    }
  }
}
```

### `PATCH /api/v1/expenses/review/:expenseId/approve`

Approves one pending expense. Requires an active Bearer token with role `MANAGER`; `USER` and `ADMIN` receive 403. The `expenseId` path parameter must be a valid 24-character MongoDB ObjectId. The request body must be empty; review identity and status are server-controlled. Approval is atomic and conditional on the stored status still being `PENDING`, so a concurrent approval or rejection cannot be overwritten. The operation sets `status` to `APPROVED`, sets `reviewedBy` from the authenticated Manager, records the server timestamp in `reviewedAt`, and sets `managerComment` to `null`. All other expense fields are preserved.

Success returns HTTP 200 with the updated expense in the standard safe expense shape:

```json
{
  "success": true,
  "message": "Expense approved.",
  "data": {
    "expense": {
      "id": "6650a4e55c7f136950000001",
      "user": "6650a4e55c7f136950000002",
      "title": "Taxi to client meeting",
      "category": "TRAVEL",
      "amount": 1250.5,
      "expenseDate": "2026-12-06T00:00:00.000Z",
      "description": "Travel to the client office",
      "vendor": "City Cabs",
      "paymentMethod": "UPI",
      "receiptNumber": "RCPT-4821",
      "billImage": null,
      "status": "APPROVED",
      "managerComment": null,
      "reviewedBy": "6650a4e55c7f136950000009",
      "reviewedAt": "2026-12-07T09:05:00.000Z",
      "createdAt": "2026-12-07T09:00:00.000Z",
      "updatedAt": "2026-12-07T09:05:00.000Z"
    }
  }
}
```

Errors: 400 for a malformed expense ID or non-empty/unexpected body, 401 for missing or invalid authentication, 403 for roles other than `MANAGER`, 404 when the expense does not exist, and 409 when it exists but is no longer pending (`Only pending expenses can be approved.`).

### `PATCH /api/v1/expenses/review/:expenseId/reject`

Rejects one pending expense. Requires an active Bearer token with role `MANAGER`; `USER` and `ADMIN` receive 403. The `expenseId` path parameter must be a valid 24-character MongoDB ObjectId. The body must contain only a `managerComment` string. It is trimmed, must contain at least one non-whitespace character, and is limited to 1,000 characters. Client-supplied status, owner, reviewer, review date, or any other unexpected field is rejected. The Manager identity comes from the authenticated request.

Rejection is atomic and conditional on the stored status still being `PENDING`, so a concurrent approval or rejection cannot be overwritten. The operation sets `status` to `REJECTED`, stores the validated comment, records `reviewedBy` and the server timestamp in `reviewedAt`, and preserves all other expense fields.

Example request:

```json
{ "managerComment": "Receipt is missing required details." }
```

Success returns HTTP 200 with the updated expense in the standard safe expense shape:

```json
{
  "success": true,
  "message": "Expense rejected.",
  "data": {
    "expense": {
      "id": "6650a4e55c7f136950000001",
      "user": "6650a4e55c7f136950000002",
      "title": "Taxi to client meeting",
      "category": "TRAVEL",
      "amount": 1250.5,
      "expenseDate": "2026-12-06T00:00:00.000Z",
      "description": "Travel to the client office",
      "vendor": "City Cabs",
      "paymentMethod": "UPI",
      "receiptNumber": "RCPT-4821",
      "billImage": null,
      "status": "REJECTED",
      "managerComment": "Receipt is missing required details.",
      "reviewedBy": "6650a4e55c7f136950000009",
      "reviewedAt": "2026-12-07T09:10:00.000Z",
      "createdAt": "2026-12-07T09:00:00.000Z",
      "updatedAt": "2026-12-07T09:10:00.000Z"
    }
  }
}
```

Errors: 400 for a malformed expense ID, missing/invalid comment, or unknown/protected body fields; 401 for missing or invalid authentication; 403 for roles other than `MANAGER`; 404 when the expense does not exist; and 409 when it exists but is no longer pending (`Only pending expenses can be rejected.`).

### `GET /api/v1/expenses/review/pending`

Manager-only review queue. Requires an active Bearer token with role `MANAGER`; regular `USER` and `ADMIN` accounts receive 403. Authentication is required (401 when missing, invalid, expired, or inactive). The queue always contains `PENDING` expenses and never accepts client-supplied owner or user IDs.

Optional strict query parameters:

- `page`: positive integer, default `1`.
- `limit`: positive integer, default `20`, maximum `100`.
- `category`: one of the configured expense categories.
- `startDate`, `endDate`: valid `YYYY-MM-DD` dates applied inclusively to the expense date in UTC. When both are supplied, start must be on or before end.
- `employeeId`: exact employee ID, such as `EMP001`.

Unknown or invalid query parameters return 400. Results are sorted by submission date oldest first (then expense ID for stable ties). Pagination returns `page`, `limit`, `totalItems`, and `totalPages`; an empty queue returns `expenses: []` with `totalItems: 0` and `totalPages: 0`.

Each employee object contains only full name, employee ID, department, and designation. No password, token version, JWT, or other private User fields are returned. A bill image contains its secure URL and image metadata only.

Example response:

```json
{
  "success": true,
  "message": "Pending expenses retrieved for review.",
  "data": {
    "expenses": [
      {
        "expenseId": "6650a4e55c7f136950000001",
        "title": "Taxi to client meeting",
        "category": "TRAVEL",
        "amount": 1250.5,
        "expenseDate": "2026-12-06T00:00:00.000Z",
        "description": "Travel to the client office",
        "vendor": "City Cabs",
        "paymentMethod": "UPI",
        "receiptNumber": "RCPT-4821",
        "billImage": {
          "secureUrl": "https://res.cloudinary.com/example/image/upload/receipt.jpg",
          "metadata": { "format": "jpg", "width": 1200, "height": 800, "bytes": 245678 }
        },
        "submittedAt": "2026-12-07T09:00:00.000Z",
        "status": "PENDING",
        "employee": {
          "fullName": "Rahul Sharma",
          "employeeId": "EMP001",
          "department": "Finance",
          "designation": "Analyst"
        }
      }
    ],
    "pagination": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 }
  }
}
```

Errors use the standard response envelope: 400 for invalid/unknown query parameters, 401 for missing or invalid authentication, 403 for any role other than `MANAGER`, and 500 for unexpected database or server errors.

Both retrieval endpoints require an active JWT for `USER`, `MANAGER`, or `ADMIN`.

### `GET /api/v1/expenses`

Returns HTTP 200 with a paginated `expenses` array and pagination metadata. `USER` results are always scoped to the authenticated employee. `MANAGER` and `ADMIN` can retrieve all employees' expenses and optionally filter using `employeeId` (the employee's `employeeId` value, such as `EMP001`). A `USER` cannot broaden access using `employeeId` or any other query parameter.

Supported query parameters:

- `page`: positive decimal integer, default `1`.
- `limit`: positive decimal integer, default `10`, maximum `100`.
- `category`: one of the expense categories listed above.
- `status`: `PENDING`, `APPROVED`, or `REJECTED`.
- `startDate`, `endDate`: valid `YYYY-MM-DD` dates, inclusive UTC calendar days. If both are supplied, `startDate` must not be after `endDate`.
- `search`: optional literal text (up to 100 characters) matched case-insensitively against title and vendor.
- `sortBy`: `expenseDate` or `createdAt`, default `expenseDate`.
- `sortOrder`: `asc` or `desc`, default `desc`.
- `employeeId`: optional employee ID filter for `MANAGER` and `ADMIN` only.

Unknown query parameters and MongoDB-style filter objects are rejected. Example:

```http
GET /api/v1/expenses?page=1&limit=10&category=TRAVEL&status=PENDING&startDate=2026-12-01&endDate=2026-12-31&search=taxi&sortBy=expenseDate&sortOrder=desc
```

Response shape:

```json
{
  "success": true,
  "message": "Expenses retrieved.",
  "data": {
    "expenses": [
      {
        "id": "6650a4e55c7f136950000001",
        "user": "6650a4e55c7f136950000002",
        "title": "Taxi to client meeting",
        "category": "TRAVEL",
        "amount": 1250.5,
        "expenseDate": "2026-12-06T00:00:00.000Z",
        "paymentMethod": "UPI",
        "receiptNumber": null,
        "billImage": null,
        "status": "PENDING",
        "managerComment": null,
        "reviewedBy": null,
        "reviewedAt": null,
        "createdAt": "2026-12-07T09:00:00.000Z",
        "updatedAt": "2026-12-07T09:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "totalItems": 0,
      "totalPages": 0
    }
  }
}
```

An unknown `employeeId` filter returns an empty result set. Invalid query parameters return 400; missing/invalid authentication returns 401.

### `GET /api/v1/expenses/:id`

Returns HTTP 200 with `{ "data": { "expense": { ... } } }` using the same safe expense fields as submission. `USER` queries are scoped by both expense ID and their own authenticated ID; another employee's expense returns 404. `MANAGER` and `ADMIN` can retrieve any expense by ID. A malformed ObjectId returns 400, a missing or unauthorized-to-user expense returns 404, and missing/invalid authentication returns 401.

```json
{
  "success": true,
  "message": "Expense retrieved.",
  "data": {
    "expense": {
      "id": "6650a4e55c7f136950000001",
      "user": "6650a4e55c7f136950000002",
      "title": "Taxi to client meeting",
      "category": "TRAVEL",
      "amount": 1250.5,
      "expenseDate": "2026-12-06T00:00:00.000Z",
      "paymentMethod": "UPI",
      "receiptNumber": null,
      "billImage": null,
      "status": "PENDING",
      "managerComment": null,
      "reviewedBy": null,
      "reviewedAt": null,
      "createdAt": "2026-12-07T09:00:00.000Z",
      "updatedAt": "2026-12-07T09:00:00.000Z"
    }
  }
}
```

## Expense update and deletion

These endpoints require an active JWT for role `USER`. Admin and Manager receive 403. A User can only mutate an expense they submitted, and only while its status is `PENDING`. For another employee's expense, the API returns 404 without revealing whether it exists. Approved or rejected expenses return 409.

### `PATCH /api/v1/expenses/:id`

Send one or more editable fields from the submission contract. The body must not be empty. Example:

```json
{
  "title": "Taxi to client meeting",
  "amount": 1320,
  "receiptNumber": null
}
```

Editable fields are `title`, `category`, `amount`, `expenseDate`, `description`, `vendor`, `paymentMethod`, and `receiptNumber`; the same field rules as submission apply. Set `receiptNumber` to `null` (or an empty string) to clear it. Ownership, status, approval/review fields, manager comments, and `billImage` are protected and rejected, as are other unexpected fields. A successful update returns HTTP 200 with `{ "data": { "expense": { ...safe expense fields... }, "duplicateWarning": null } }` or a `POTENTIAL_DUPLICATE` warning object as described above. The current expense ID is excluded from the check.

To replace the bill image, use `multipart/form-data` with one file field named `billImage` and any optional editable text fields. To remove an image without replacing it, send JSON `{ "removeBillImage": true }` or a multipart text field `removeBillImage=true`. Do not send `billImage` text, a Cloudinary URL, or public ID. Replacements and removals are accepted only for the owner's pending expense. The same JPEG/PNG/WebP signature check and 5 MB limit apply. Previous assets are deleted only after the database update succeeds. Failed cleanup is logged without credentials and retained in the `BillImageCleanup` collection for retry.

Errors: 400 for malformed IDs or invalid/empty bodies, 401 for missing or invalid authentication, 403 for Admin/Manager, 404 when the expense is missing or belongs to someone else, 409 when it is no longer pending, and 500 for unexpected persistence errors.

### `DELETE /api/v1/expenses/:id`

No request body is required. A successful delete returns HTTP 200 with `{ "success": true, "message": "Pending expense deleted.", "data": { "expenseId": "..." } }`. Only a matching, owned `PENDING` expense is deleted; a non-pending expense returns 409. Missing/foreign records return 404, malformed IDs return 400, unauthenticated requests return 401, and Admin/Manager requests return 403.

The current schema has no expense deletion audit or soft-delete field. This endpoint therefore hard-deletes only pending expenses; reviewed expense history remains unchanged and cannot be deleted here.

If an expense has a bill image, its cleanup request is durably staged before the expense is removed. Cloudinary deletion is attempted after the database deletion. Failed cleanup remains in the internal `BillImageCleanup` collection with its public ID, reason, and attempt count for retry; the API response does not claim that such an asset was deleted. This collection is internal and is not returned by expense APIs.
