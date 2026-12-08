# Frontend API integration

The browser API layer lives in `client/src/services`. All requests use the Axios instance in `apiClient.js`; its base URL comes from `VITE_API_BASE_URL` and falls back to `http://localhost:5000/api/v1` for local development. Configure the variable with the complete API prefix. No production origin is hardcoded.

## Authentication and responses

`apiClient` reads the bearer token from the existing `authToken.js` utility and attaches it to requests other than login. It leaves `FormData` content type selection to the browser so multipart boundaries are correct. JSON requests use Axios defaults, and report downloads request blobs. Successful JSON service calls use `requestData` and return the envelope's `data` value; `authService.js` retains its existing response checks for login and `/auth/me`.

An authenticated 401 clears the token and emits `fintrack:session-expired`, which `AuthContext` handles by clearing the current user. Login 401 responses are excluded. A 403 is surfaced as a permission error and does not log out the user.

`normalizeApiError` provides `status`, `message`, `fieldErrors`, `details`, `code`, and `isNetworkError`. Backend validation issue arrays are retained and mapped by field for forms. Known HTTP statuses receive user-safe fallback messages; technical server details are not surfaced. Network failures receive a connection message. Callers can use `error.apiError` from Axios failures.

## Service modules and endpoint mappings

| Module | Backend endpoints |
| --- | --- |
| `authService.js` | `POST /auth/login`, `GET /auth/me` |
| `employeeService.js` | `POST /users`, `GET /users`, `GET /users/:id`, `PATCH /users/:id`, `PATCH /users/:id/status`, `DELETE /users/:id` |
| `expenseService.js` | `POST /expenses`, `GET /expenses`, `GET /expenses/:id`, `PATCH /expenses/:id`, `DELETE /expenses/:id` |
| `approvalService.js` | `GET /expenses/review/pending`, `GET /expenses/review/:expenseId`, `PATCH /expenses/review/:expenseId/approve`, `PATCH /expenses/review/:expenseId/reject`, `GET /expenses/:expenseId/review-history`, `GET /expenses/my/review-status` |
| `analyticsService.js` | `GET /expenses/analytics/summary`, `/categories`, `/monthly`, `/employees` |
| `reportService.js` | `GET /reports/expenses`, `/employees`, `/departments`, `/monthly`, `/yearly`, `/financial-summary`; CSV and Excel exports at `/reports/expenses/export/csv` and `/reports/expenses/export/excel` |
| `aiExpenseEstimateService.js` | `POST /ai/expense-estimate` |
| `aiExpenseInsightsService.js` | `GET /ai/expense-insights` |
| `aiManagerSummaryService.js` | `POST /ai/manager-summary` |
| `organizationSettingsService.js` | `GET /organization-settings`, `PATCH /organization-settings` (Admin only) |
| `notificationService.js` | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| `searchService.js` | `GET /search` (authenticated global search) |

Service functions accept query parameter objects matching the strict backend validators. Employee operations are Admin-only; pending review and decisions are Manager-only; personal review status and expense writes are User-only. The API remains authoritative for role checks.

`NotificationCenter` in the shared app header loads the latest 20 notifications when opened, refreshes the unread badge every minute, and supports marking one or all notifications as read. It links Manager submission notifications to the review queue and employee decision notifications to the expense details page.

`searchService.js` calls the authenticated `GET /search` endpoint through `apiClient` and `requestData`. The shared header's `GlobalSearch` waits 250 ms after typing, sends only queries with at least two characters, requests up to five results in each of the employee, expense, and report groups, and aborts or ignores stale requests. Backend role scope is authoritative; the browser renders only the groups returned by the API. Search suggestions navigate using their internal `href` values and do not include full expense or employee records.

The shared sidebar links to the client-only `/help` Help Center. It filters bundled guides and FAQs using the current signed-in role; Admin employee-management and Organization Settings guidance is rendered only for Admin. FAQ search and accordion state are local, and the page does not submit support tickets or call a backend API.

`createExpense(expense, billImage)` and `updateExpense(id, changes)` accept a browser `File` in `billImage`. The client permits JPEG, PNG, and WebP up to 5 MB, then sends the file under the `billImage` multipart field. The backend's signature and size validation remains final authority. Other expense requests use JSON. Update can pass `{ multipart: true }` as its third argument when multipart text fields are needed without a replacement file.

`downloadExpenseCsv(params)` and `downloadExpenseExcel(params)` receive blob responses, use the server's `Content-Disposition` filename when supplied, start a browser download, and revoke their temporary object URL. HTTP errors (including oversized export 413 responses) reject with normalized `apiError` information.

The Admin Employee Management page at `/admin/employees` uses the existing `employeeService.js` functions and Admin-only `/users` API. It uses server pagination, server-supported search and role filters, and exposes only supported profile edits. The API does not provide a status filter. Deleting a regular employee calls the soft-delete endpoint; it deactivates and retains the account for historical references. Managers can be created, but their role cannot be changed through profile edits. Employee creation passwords are submitted once and are not retained or displayed after success.

The Admin Organization Settings page at `/admin/settings` uses the shared Axios client through `organizationSettingsService.js`. It loads and updates company details, expense submission enablement and maximum amount, receipt requirements, and financial-year start month through the Admin-only settings API. PATCH requests contain only editable settings groups; API authorization remains enforced by the backend. Blank optional contact fields are sent as `null`, and a blank receipt threshold disables that threshold. Amounts are stored amount units because the API does not define a currency.

The USER-only `/employee/analytics` page calls `getExpenseSummary` and `getExpenseCategoryAnalytics` with the selected UTC `startDate`/`endDate`, then calls `getMonthlyExpenseAnalytics` for each calendar year intersecting the selected period. It filters those monthly results to the selected months. The backend scopes USER analytics to the authenticated token identity; the page sends no employee identifier. Presets are current month, previous month, last 3 months, last 6 months, and current financial year to date (April through March, UTC). These analytics endpoints do not return period comparison data, so the page does not display comparisons. Amounts use stored expense units because the expense schema has no currency field.

## Custom hooks

`useEmployees(params, { enabled })`, `useExpenses(params, { enabled })`, `useApprovals(params, { enabled })`, and `useReports(params, { enabled })` expose `{ data, error, isLoading, refetch }`. The `params` object carries the endpoint's pagination and filter fields. Data is owned locally by the consuming hook instance; hooks do not copy server data into global contexts. Authentication remains in `AuthContext`.

There is no Redux or other server-state library in the client dependencies. The generic `useApiResource` implements request cancellation on unmount/parameter changes, loading/error state, and refetch. Current route coverage and placeholder pages are listed in `FINAL_PROJECT_READINESS_REPORT.md`.

The AI expense estimator uses the shared `apiClient` and `requestData` helpers. Its page is available to authenticated roles and sends only trip details to the backend. It displays an approximate planning result; it does not create an expense record.

The AI expense insights page uses the same shared Axios client and is accessible to authenticated roles. It requests a validated period and displays backend-calculated totals separately from advisory AI observations. Amounts are shown as stored amount units because expenses do not record a currency code.

The Manager AI Summary page uses the same shared Axios client and submits only a validated reporting period. It is available under Manager and Admin role routes, displays backend report figures separately from advisory Gemini text, and contains no expense mutation actions.

All AI calls require the existing authenticated session and are authorized by the server. Each endpoint allows five requests per authenticated user per 15 minutes; the frontend should show the safe API error and must not automatically retry a failed AI generation. AI results may be reused from a server process cache for five minutes (estimates) or ten minutes (insights and manager summaries). Those caches are worker-local and may return newly generated content after restart or when requests reach another server instance. Empty insight/summary periods return without triggering Gemini. Gemini configuration, model selection, prompt construction, and token limits are server-only; never add Gemini credentials to `VITE_*` variables or browser requests. AI responses are advisory, and the existing expense create/update/approval APIs remain separate.

## Contract notes

The backend currently exposes one current review decision on an expense. Its review-history endpoint returns zero or one event, as described in `API_CONTRACTS.md`; the frontend service does not assume a multi-event audit log. Employee deletion returns the backend's retained/deactivated employee response. Analytics endpoints are separate from the reports endpoints so their data shapes remain distinct.
