# Postman backend API testing guide

## Scope and endpoint inventory

The collection was checked against the actual Express route registrations in `server/src/routes` and mounted under `/api/v1` in `server/src/app.js`. It contains **36 distinct implemented endpoints** represented by **63 Postman requests** (positive flows and safe negative/security cases) in the 11 requested folders. The health endpoint is public. Authentication/authorization and strict request validators are wired per route; the role and expected statuses are recorded in each request description.

The `Shekhawat FinTrack – Local` environment uses `http://localhost:5000` as the API origin. No account credentials, JWT secret, MongoDB URI, Gemini key, or Cloudinary secret are stored in either export. Enter dedicated test account details and secrets locally in Postman only. The login tests store tokens into the matching environment variables without printing token values.

## Safe setup

1. Use a dedicated local/test MongoDB database with synthetic users and expenses. Do not point this environment at production or a database containing real employee/financial data.
2. Start MongoDB and the backend using the project's normal local setup. The backend requires `MONGODB_URI` and `JWT_SECRET`; Admin initialization also requires a separate `ADMIN_SETUP_SECRET`. Configure secrets in the ignored `server/.env`, never in exported Postman files.
3. Import both JSON files into Postman and select **Shekhawat FinTrack – Local**. Set `adminEmail`, `adminPassword`, `adminSetupSecret`, plus manager and employee test emails/passwords and unique employee IDs in the local environment. Use passwords meeting the backend's 12-character minimum.
4. Run `Health Check`. Expect 200 and `database: connected` before proceeding. A 503 indicates the backend is running but MongoDB is disconnected.
5. Run **Bootstrap admin** only against an empty dedicated test database where no Admin exists. It creates a persistent Admin account. The bootstrap implementation is one-time and returns 409 once an Admin exists. Skipping this request is correct for an already seeded disposable test database.
6. Run Admin login, create a test Manager and test employee, then their login requests. The scripts save `adminToken`, `managerToken`, `employeeToken`, `managerId`, and `employeeId` when response fields exist.

## Recommended execution order

1. Health check, then bootstrap only when needed, Admin login, create test Manager and employee, and login as each role.
2. Test `/auth/me`, invalid credentials, missing token, and invalid token. A naturally expired token can be checked after the configured JWT lifetime (default 15 minutes); do not forge tokens with any real secret.
3. In **Expense Management**, submit a valid synthetic expense and confirm the captured `expenseId`; check the response and matching expense in MongoDB Compass using the dedicated test database. Run list/detail/isolation, validation, update, and image upload where Cloudinary is configured.
4. For update/delete lifecycle tests, keep one pending expense for update and a separate pending test expense for deletion. The DELETE expense request hard-deletes only the named pending test expense. Never substitute an existing record ID. Verify persistence after update/delete in the dedicated database.
5. For approval tests, run **Submit approval lifecycle expense** and **Submit rejection lifecycle expense**, then review as Manager and approve/reject the corresponding separate IDs. Then repeat approval against that reviewed test expense to check 409, and use a whitespace-only comment to check rejection validation. Verify status, `reviewedBy`, `reviewedAt`, and `managerComment` in MongoDB and employee-facing status/history responses.
6. Run analytics and report requests with matching date filters. Compare the report endpoint's filtered rows/aggregates with CSV/XLSX exports using identical filters; exports are binary attachments. Check pagination/sorting by changing documented query values.
7. AI requests are authenticated and read-only. Invalid input and unauthorized-role cases do not require Gemini. Valid non-empty requests may use Gemini and the endpoint-specific quota is five calls per user per 15-minute window. Empty insight/summary datasets skip Gemini. Test provider errors only in a controlled window with server-side Gemini configuration; never place the key in Postman. Do not send more than six requests merely to trigger rate limiting unless the local test account and quota window are disposable.

## Request and response checks

Every request description identifies HTTP method, endpoint, required headers, body, role, expected success status, and expected errors. JSON APIs use the `{success,message,data}` envelope. CSV and XLSX requests return file attachments. Check that safe User/Expense responses omit secrets and internal fields. For access-control checks, expect 401 without/invalid token, 403 for an authenticated disallowed role, and 404 for a User attempting to access another employee's expense.

Use the Postman response pane to capture a failure's request name, method/URL (redact private query data), status, and safe `message`/error body. Never export or paste token values. MongoDB verification should use Compass or a Mongo shell connected directly to the dedicated test database; do not modify or delete records manually for this checklist.

## Current execution status

Preparation completed: route/controller/middleware/configuration/docs and existing Node tests were inspected; Postman collection and local environment were generated. The latest server automated suite passed (166/166). Live HTTP/MongoDB integration tests require a running local backend, a dedicated test database, and dedicated test credentials. The local health request timed out during Phase 9 Step 1, and no live data-changing requests were sent. See [the final integration test plan](FINAL_INTEGRATION_TEST_PLAN.md) for the full MERN workflow, test data, and database verification sequence. Record each executed result in the checklist below before treating the APIs as integration-tested.

## Testing checklist

- [ ] Health returns 200 and reports MongoDB connected.
- [ ] Bootstrap returns 201 only on empty dedicated test DB; repeat returns 409; wrong setup secret returns 401.
- [ ] Admin, Manager, and employee login; invalid credentials return generic 401; login limit checked only in controlled test.
- [ ] `/auth/me`: valid, missing, invalid, and (after expiry) expired token cases.
- [ ] Admin employee create/list/detail/profile/status behavior, duplicate constraints, and non-Admin 403.
- [ ] Valid expense submit creates MongoDB record; response ID and fields match persisted record.
- [ ] Expense list/detail, update persistence, pending deletion, validation failures, duplicate warning, and cross-employee isolation.
- [ ] Bill-image upload succeeds with synthetic image when Cloudinary is configured; invalid/oversized image rejected.
- [ ] Manager pending queue/detail, approval, rejection with comment, rejection without comment, repeat review conflict, and User 403.
- [ ] Review status/history reflect persisted status and review metadata.
- [ ] Summary/category/monthly/employee analytics and empty datasets; invalid filters rejected.
- [ ] Expense/employee/department/monthly/yearly/financial reports, filters, pagination, and sorting.
- [ ] CSV/XLSX rows match the corresponding filtered expense report.
- [ ] AI estimator/insights/manager summary valid and invalid inputs; auth/role failures; empty datasets; structured output; safe provider failure; read-only behavior.
- [ ] AI and login rate limits checked only with dedicated test accounts and a controlled quota window.
- [ ] Record failures with request, response status, safe message, and likely cause; do not change implementation just to clear a failure.

