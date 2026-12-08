# Final integration test plan

## Purpose and safety boundary

This document prepares end-to-end testing for the React client, Express API, MongoDB, Cloudinary, and Gemini integration. It is a plan only. No Postman/API request, browser workflow, database operation, Gemini call, or Cloudinary upload/deletion was performed while preparing it.

Run the plan only against an isolated local/test deployment and a dedicated synthetic-data database. Do not point the Postman environment or client at production or a database containing real employee/financial data. Never put passwords, JWTs, setup secrets, MongoDB URIs, Cloudinary credentials, or Gemini keys in this document or exported artifacts.

## Test accounts and synthetic data

### Required accounts

Create these accounts through the actual setup paths:

| Account | Creation path | Use |
| --- | --- | --- |
| Test Admin | `POST /api/v1/auth/bootstrap-admin` on a dedicated empty database, or use a pre-seeded dedicated test Admin | Create/manage employees; organization reports; Manager summary; all-role authorization checks. |
| Test Manager | Admin calls `POST /api/v1/users` with `role: MANAGER` | Pending queue, review decisions, organization reports, Manager insights and summary. Only one Manager is allowed by the User model's singleton index. |
| Test Employee A | Admin calls `POST /api/v1/users` with `role: USER` | Submit, list, update, and delete owned expenses; employee insights; ownership checks. |

Use synthetic names, `example.test` email addresses, unique employee IDs, and locally supplied passwords meeting the 12-character minimum. Keep credentials only in the local Postman environment or another approved local secret store. Bootstrap is one-time; skip it if the dedicated test database already has its test Admin.

### Recommended additional test identity

Create **Test Employee B** (role `USER`) for cross-employee IDOR checks and as a disposable soft-delete target. Employee A and Employee B must each have their own authenticated session and at least one synthetic expense for ownership tests. If a separate deletion target is preferred, create a fifth disposable employee. Employee deletion is a soft delete and cannot be undone using the status endpoint because deleted records are excluded from lookup.

### Synthetic expense fixtures

Use unique run labels/receipt values and dates valid for the test run (a real UTC calendar date no later than today). Keep amounts and vendor names clearly synthetic. Prepare separate pending expenses so tests do not consume or conflict with each other's state:

- **Update fixture:** Employee A's pending expense for edit and optional image replacement/removal.
- **Delete fixture:** a separate Employee A pending expense; DELETE hard-deletes this expense record.
- **Approval fixture:** Employee A pending expense reviewed and approved once.
- **Rejection fixture:** another Employee A pending expense reviewed and rejected with a comment.
- **Duplicate pair:** two Employee A expenses with same UTC date, amount, category, and same/similar vendor; duplicate detection warns but does not block submission.
- **Isolation fixture:** Employee B-owned expense, requested by Employee A for expected 404.
- **Report fixtures:** include pending, approved, and rejected synthetic expenses across two departments and multiple UTC months/years so filters, summaries, and sorting have meaningful output.

Keep fixture IDs in the local environment only. Do not reuse a reviewed expense for the pending deletion test.

## Preconditions

- Dedicated test database and database account with least-privilege access; confirm the selected URI points only to that test database.
- Server and client configuration using local/test origins, strong independent server-side JWT and Admin setup secrets, and `NODE_ENV=production` behavior when validating deployment settings. Never place Gemini credentials in Vite or Postman exports.
- MongoDB reachable and indexes built before API startup; health endpoint must report `database: connected`.
- Dedicated test accounts above. If starting from empty DB, bootstrap the Admin once before employee creation.
- Cloudinary test credentials and a test folder only for image cases. Prepare harmless, synthetic valid JPEG/PNG/WebP images, plus an invalid non-image and an image larger than 5 MiB. Do not use real receipts.
- For live AI cases only, a controlled Gemini test configuration with explicit quota/cost monitoring. Invalid-input, auth, and role cases do not require a provider call. Do not run AI rate-limit exhaustion without an approved disposable quota window.
- Import `postman/Shekhawat-FinTrack.postman_collection.json` and the local environment. Set credentials locally, and ensure the chosen collection contains the latest requests. The frontend can be used for user-visible workflow checks.
- A MongoDB inspection method connected to the test database (Compass or `mongosh`) and a way to record safe request/response evidence.

## Execution order and scenarios

### 1. Environment and server startup

- Confirm server configuration exists without printing secret values; confirm `.env` is ignored and not in exports.
- Start MongoDB, API, and client using the documented local commands.
- Expected: server waits for MongoDB and User/Cleanup indexes before listening; no credentials appear in startup output. If startup fails, stop here and record only safe diagnostics.
- Confirm CORS is set to the exact test client origin and that the API is not configured to use production resources.

### 2. Health check and MongoDB connection

- `GET /api/v1/health`, no token.
- Expected: 200 with `database: connected`; if disconnected, 503 and stop before state-changing scenarios.
- Confirm the server is the intended test instance and the database name is the isolated test database.

### 3. Authentication

Run separately for Admin, Manager, and Employee A (and Employee B if provisioned):

- Login through the UI (`POST /auth/login`), confirm role-correct landing page and authenticated `/auth/me` profile.
- Logout in the UI. There is no logout API endpoint: logout clears the client token/session and routes to login. Confirm protected navigation redirects to `/login` afterward.
- Invalid email/password returns generic 401. Missing and malformed/invalid JWT return 401. Check expired JWT after its configured lifetime (default 15 minutes) with a locally issued test token; do not forge tokens using the real secret.
- Check stale token after deactivation: old token returns 401; after reactivation the user must log in again.
- Expected safe profile contains no password hash, `tokenVersion`, or `deletedAt`.
- Role matrix samples: Employee on `/users` or Manager review endpoints gets 403; Manager on `/users` gets 403; Admin on Manager-only review decisions gets 403; Employee on organization report endpoints and Manager summary gets 403. Unauthenticated access to protected APIs gets 401.

### 4. Admin employee management

Run API cases in Postman; the current `/admin/employees` frontend route is a placeholder and does not provide CRUD UI.

- Admin creates Manager and Employee A with unique synthetic fields: expect 201 and safe employee data. Creating an Admin through `/users` or supplying extra/protected fields returns 400; duplicate email, employee ID, or a second Manager returns 409.
- Admin lists employees with search/filter/pagination and reads an employee detail: expect 200, correct page metadata, no credentials/internal fields.
- Admin updates profile fields: expect persisted `fullName`, `department`, `designation`, or `phoneNumber`. Attempts to update role/email/employee ID/status/password through profile PATCH return 400.
- Admin changes Employee A status to INACTIVE: expect status change and token version increment; old session gets 401. Reactivate with ACTIVE and require a fresh login.
- Soft-delete only Employee B or the dedicated disposable USER: expect 200 with inactive/retained profile, a `deletedAt` set in MongoDB, token invalidation, and exclusion from ordinary listings. This does not hard-delete the User. Admin/Manager deletion returns 409; self-delete returns 400. Do not attempt to soft-delete the only Admin/Manager via status changes; singleton protection returns 409.
- Non-Admin calls to employee management return 403.

### 5. Employee expense workflow

Using Employee A and synthetic fixtures:

- Submit valid expense JSON: expect 201, server-derived `user`, `PENDING`, null reviewer/review date/comment, and safe expense response. Verify it is stored once in MongoDB.
- Submit with valid bill image in multipart after file tests are enabled: expect 201 and Cloudinary secure URL/metadata; compare the returned expense ID and image fields with MongoDB.
- List own expenses with filters and pagination: expect only Employee A's records, correct sorting and pagination. Detail for owned ID returns 200; Employee B's ID returns 404 to Employee A.
- Update pending fixture fields: expect 200; verify fields and `updatedAt` changed and the owner/status/review fields did not. Updating an approved/rejected fixture returns 409. Protected/unknown fields return 400.
- Duplicate pair: second matching submission/update succeeds with `duplicateWarning`; it is advisory and does not reject the expense.
- Delete the separate pending Delete fixture: expect 200; confirm Expense document is gone. Reviewed expense deletion returns 409; foreign/nonexistent ID returns 404. Expense DELETE is a hard delete of pending Expense only.
- Employee-facing review status and history responses should update after the Manager workflow below.

### 6. Manager approval workflow

- Manager views pending queue and review detail: expect only pending entries in queue, safe employee projection, oldest-first order, correct filters/pagination, and no password/token/private fields.
- Approve Approval fixture: expect 200 and one transition to `APPROVED`; `reviewedBy` is authenticated Manager, `reviewedAt` is server-set, and `managerComment` is null.
- Reject Rejection fixture with a nonblank comment: expect 200 and `REJECTED`; comment is trimmed and reviewer/time are set from authenticated Manager/server.
- Reject with missing/blank comment returns 400. Re-reviewing either reviewed fixture returns 409 and does not overwrite the first decision. Employee approval attempts return 403.
- Employee A refreshes personal expenses/review status/history: both decisions and rejection comment are visible in the expected safe shapes.
- Verify MongoDB fields against response and ensure no second review state was written.

### 7. Reports and analytics

Use the same filter values/date bounds in API and UI comparisons:

- Expense report: filter by dates, department, employee ID, category/status; verify summary includes the full filtered set while rows/pagination reflect the page.
- Employee report: verify only regular, non-deleted USER accounts are grouped; test date, department, employee filters, supported sort fields/directions, and pagination.
- Department report: verify department counts/totals and status amounts, with pagination and supported sorting.
- Monthly/yearly reports: verify year and date-range behavior, UTC grouping, zero-fill rules, and status totals. Combining `year` with a date range is invalid and returns 400.
- Financial summary: verify overall totals/averages, status counts and amounts, filters, and empty-result zero values.
- Analytics: test summary/category/monthly for the allowed roles; Employee results must be self-scoped. Employee analytics is Manager/Admin-only.
- CSV and XLSX exports: use the exact same supported filters as the expense report (exports do not accept page/limit). Verify content type, attachment filename, rows/columns, and that exported filtered rows match the unpaginated expected set. An oversized export returns 413; narrow the test filters rather than repeatedly generating oversized files.
- Compare API aggregates to MongoDB queries on the synthetic fixtures; account for UTC inclusive date filters and organization-wide Manager/Admin reporting scope.

### 8. AI functionality

Perform live valid-generation tests only in a controlled environment with the real server-side Gemini configuration and approval to consume quota:

- Estimator: valid synthetic trip request for any authenticated role; invalid date/range/enum and extra-field requests return 400. Verify structured schema, ordered amount ranges, trip fields matching request, and no Expense/Cleanup writes.
- Employee insights: Employee A receives only their own aggregate scope; Manager insights use the documented organization-wide scope. Test supported/invalid periods, populated and empty periods, structured `facts` and advisory `aiInsights`, and safe provider errors. Empty periods should return facts without Gemini generation.
- Manager summary: Manager and Admin can generate; Employee receives 403. Test valid/invalid period, empty and populated datasets, structured facts/summary, and safe provider errors. Employee names/IDs must not enter AI output/prompt fixtures; no Expense/approval writes occur.
- Rate limits are **five requests per user per endpoint per 15-minute window**. Test the sixth valid request only with an explicitly disposable quota window; invalid requests should be rejected before consuming the limiter. Each AI endpoint has its own limiter.
- Cache behavior is process-local: estimator 5 minutes; insights and Manager summary 10 minutes. A cache hit has no response marker. Verify cache details with existing automated service tests or controlled test instrumentation; do not infer a cache hit only from similar generated prose. Multi-instance deployments have independent cache/limiter state.
- For provider-error scenarios, use only an approved controlled test configuration. Never put the key in the browser, Postman export, test output, screenshots, or failure report. Do not use invalid production credentials as a test.
- Snapshot relevant Expense fields/count before and after each AI call; expected: no change.

### 9. Cross-role security

- Employee A requests Employee B's detail, update, delete, and review history: expected 404; no foreign data or existence detail is disclosed.
- Employee cannot access Admin users, Manager queue/detail, approve/reject, organization reports, Manager summary, or employee analytics; expected 403 after authentication.
- Manager cannot use Admin employee management; expected 403. Manager can use report/analytics scopes as documented.
- Admin and Manager organization-wide report visibility is intentional in current contracts; verify it and obtain business-owner confirmation. Admin is not allowed to call Manager-only approval decision endpoints.
- Without a session, open protected UI routes directly; expect redirect to login. With the wrong role, expect `/403` or the documented role landing redirect. Verify server-side API 401/403 independently because frontend guards are not the authorization boundary.
- Check API payloads for password, JWT, tokenVersion, deletedAt, or private User fields. Cloudinary `publicId` is stored internally and is included in ordinary `toSafeExpense` billImage responses per current contract; manager queue/report projections omit it. It is an identifier, not a credential. Verify safe-user projections and ensure no Cloudinary API secret is exposed.

### 10. Full end-to-end regression

Repeat the user-visible path from login through submit, list/detail/edit, manager decision, employee status refresh, reporting/export, and logout using separate fixtures for each terminal state. Verify all requests stay on the test API origin, no data crosses account scope, loading/errors remain usable, and the test database contains only expected synthetic mutations. Re-run only the test scenarios affected by any failure fix.

## File upload test matrix

| Scenario | Expected result | Persistence/Cloudinary check |
| --- | --- | --- |
| Valid small JPEG, PNG, and WebP signatures | Accept (201 submit or 200 pending update) | Cloudinary secure URL and image metadata saved; check the bill image public ID in MongoDB. |
| File over 5 MiB | 400 with safe size message | No new asset or Expense image change. |
| Invalid signature/content or empty file | 400 | No asset created. Client MIME/extension alone must not make it pass. |
| Unsupported extra file/too many multipart fields/oversized text field | 400 | No database or asset mutation. Parser bounds: one file, 9 fields, 10 parts, 8 KiB per field. |
| Replace existing image on a pending owned expense | 200 | Expense points to new asset; successful old-asset cleanup removes its cleanup queue row. If cleanup fails, a `PENDING` BillImageCleanup row remains and attempts increase. |
| Remove existing image on a pending owned expense | 200 | Expense billImage unset; same cleanup behavior as replacement. |
| Delete pending expense with image | 200 | Expense removed; Cloudinary deletion attempted; cleanup row is absent on success or remains pending on failure. |
| Upload/replacement/removal by wrong role, foreign owner, or reviewed expense | 403, 404, or 409 according to case | No foreign or reviewed Expense mutation; clean up only test assets. |

## MongoDB verification checklist

Inspect only the dedicated test DB and only by test IDs:

- **User:** `role`, `status`, `employeeId`, `email`, `createdAt`, `updatedAt`, `tokenVersion`, `deletedAt`. Password is a bcrypt hash and should never be copied into evidence. Employee status changes increment tokenVersion; soft delete sets INACTIVE/deletedAt and retains the document.
- **Expense:** `_id`, `user`, editable fields, `expenseDate`, `status`, `reviewedBy`, `reviewedAt`, `managerComment`, `billImage.publicId`, `billImage.secureUrl`, metadata, `createdAt`, `updatedAt`. Submission sets owner from auth and PENDING. Approval/rejection sets status/reviewer/time and rejection comment as appropriate. Update changes only submitted editable fields. Pending DELETE removes the Expense document.
- **BillImageCleanup:** `publicId`, `reason` (`REPLACED`, `REMOVED`, `EXPENSE_DELETED`, or `UPLOAD_ROLLBACK`), `expenseId`, `status`, `attempts`, timestamps. Successful cleanup removes the queue record; failure leaves a PENDING retry record. Do not manually delete retry records during testing.
- Compare database state before/after AI requests; `Expense` and `BillImageCleanup` should have no AI-triggered changes.
- Compare each API response ID/status/owner/reviewer/timestamp to persisted values. API serialization may format dates as ISO strings; MongoDB stores Date values.

## Failure reporting format

For each failure record:

```text
Run ID / timestamp (UTC):
Scenario and step:
Client screen or Postman request name:
HTTP method and path (redact sensitive query values):
Test role/account alias (never email/password/token):
Expected result/status:
Actual result/status:
Safe response message and field errors:
MongoDB before/after observation (test IDs only):
Cloudinary/Gemini state if applicable (no credentials/provider raw text):
Likely cause / reproducibility:
Evidence filename (redacted screenshot/log):
```

Do not include Authorization headers, passwords, setup secrets, full Mongo URIs, API keys, real employee data, or raw provider errors. Do not alter implementation just to make an expected result pass; record discrepancies for review.

## Final acceptance checklist

- [ ] Dedicated isolated test DB/origin confirmed; no production data or secrets in exports/evidence.
- [ ] Health is 200 and database connected before any workflow mutation.
- [ ] Admin, Manager, Employee A, and optional Employee B accounts are synthetic and have correct roles.
- [ ] Login, logout, invalid credentials/token, expired token, and role checks pass.
- [ ] Admin CRUD and status rules match API contracts; deletion is confirmed as soft deletion only for regular USER accounts.
- [ ] Employee create/list/detail/update/delete and ownership behavior pass; duplicate warning remains advisory.
- [ ] Manager approval/rejection transitions are atomic and visible to the employee; reviewed items cannot be changed/reviewed again.
- [ ] Reports, analytics, filters, pagination/sorting, and CSV/XLSX output agree with the test fixtures.
- [ ] JPEG/PNG/WebP and invalid/oversized/replacement/removal/deletion paths match the upload matrix; cleanup failures remain queued.
- [ ] AI schemas, permissions, scopes, safe provider failures, limits, cache behavior, and no-mutation expectations are verified in a controlled window.
- [ ] Cross-role API and direct-route UI restrictions pass; no sensitive user data is returned.
- [ ] Every failure is recorded with safe evidence; successful cleanup of test-only cloud assets is confirmed.
- [ ] Final test report distinguishes automated checks from live integration scenarios and lists any skipped/unavailable prerequisites.

## Known prerequisites and current state

The prior integration review found the local API did not respond on port 5000 at that time. A dedicated reachable backend/database, dedicated accounts, Cloudinary test configuration, and controlled Gemini configuration/quota are therefore prerequisites, not assumed available. The current Admin employee React page remains a placeholder; employee management scenarios must use the verified API/Postman requests until that UI exists. This plan was prepared without executing any of its scenarios.
