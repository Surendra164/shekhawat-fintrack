# Search Bar and Notification System Review

## Scope and result

This review inspected the React shared layout, local search components and services, Express routes/controllers/validators, search services, expense submission and review transitions, and the MongoDB models.

| Feature | Current status |
| --- | --- |
| Search | Page-level search exists for employees and expenses. The shared top-bar search is a visual placeholder; there is no global search API. |
| Notifications | Visual placeholder only. There is no notification model, backend route/service, persistence, unread/read state, or expense-event notification creation. |

No application code was changed. This document is the only deliverable from the inspection.

## Part A — Search

### Existing frontend components

- `client/src/components/layout/AppLayout.jsx` renders a static “Search workspace” block and a keyboard shortcut visual. It is not an input, has no event handler, and does not navigate or query an API.
- `client/src/components/ui/SearchInput.jsx` is a reusable controlled search field. It has no global-search behavior by itself.
- `client/src/components/ui/Table.jsx` supports local filtering or a controlled query callback. It is presentation behavior, not a shared search service.
- `client/src/pages/AdminEmployeesPage.jsx` debounces text input and calls the employee listing hook with server-side `search` plus role and pagination.
- `client/src/pages/MyExpensesPage.jsx` debounces its search and calls the expense list API.
- `client/src/services/employeeService.js` and `client/src/services/expenseService.js` use the shared Axios client for those page-level requests.

### Existing backend search support

| Data | Existing endpoint and implementation | Current access and scope |
| --- | --- | --- |
| Employees | `GET /api/v1/users?search=...`; `listUsersQuerySchema` and `listEmployees()` match name, email, or department using escaped literal text. | Admin only. Results omit soft-deleted users and pass through the safe user projection. |
| Expenses | `GET /api/v1/expenses?search=...`; `listExpensesQuerySchema`, `createExpenseFilter()`, and `listExpenses()` match title or vendor. | User, Manager, and Admin. A User's query is scoped to `req.user.id`; Manager/Admin use the existing organization-wide expense scope. |
| Reports | `GET /api/v1/reports/*` provides filters such as employee ID, department, category, status, and dates. No general text-search parameter exists in report validators. | Manager and Admin only. |
| Employee expense analytics | `GET /api/v1/expenses/analytics/employees` accepts an exact `employeeId` filter. It is not a general employee directory search. | Manager and Admin only, with report-style aggregates. |

Relevant implementations include `server/src/routes/userRoutes.js`, `server/src/validators/userValidator.js`, `server/src/services/userService.js`, `server/src/routes/expenseRoutes.js`, `server/src/validators/expenseValidator.js`, `server/src/services/expenseService.js`, and `server/src/routes/reportRoutes.js`.

### Missing global-search functionality

- A real, accessible top-bar input or search dialog.
- Keyboard activation, query state, debouncing, loading/error/empty states, result navigation, and dismissal behavior.
- A global search endpoint that combines module results under one authorization policy. Existing endpoints search only their own resource and have incompatible response/pagination shapes.
- A policy for which result types and employee fields each role may see.

### Recommended architecture

Add a small authenticated `GET /api/v1/search?q=...` endpoint with strict query validation (bounded query length, optional allow-listed result types, and bounded result limits). A `searchService` should return a small discriminated result shape, such as `{ type, id, label, description, href }`, and delegate to or reuse existing search rules. Do not return complete expense documents, descriptions, bill-image metadata, credentials, or report aggregates from a suggestion result.

Recommended role behavior:

- **USER:** search only their own expense titles/vendors. Derive the employee scope from the authenticated token; never accept an employee ID for scope.
- **MANAGER:** search expenses within the Manager's existing reporting/expense scope. Include employee suggestions only if the result projection is deliberately limited to fields Managers already may see in reports.
- **ADMIN:** search expenses and employee accounts using safe user fields. Do not return password hashes, token versions, deleted accounts, or protected account fields.

Use literal/escaped matching, allow-listed result types, bounded result counts, and existing backend authorization as the security boundary. The React UI should cancel or ignore stale queries, clear results on logout/role change, use the existing Axios client, and show only links the current role may access. The top-bar control should work on mobile and desktop, support keyboard activation and Escape, and use an accessible dialog/listbox pattern. The frontend guard is supplementary; the endpoint must enforce scope itself.

### Search files recommended for implementation

**Frontend files to modify:**

- `client/src/components/layout/AppLayout.jsx` — replace the static search block with the interactive global-search entry point and result panel.
- `client/src/components/ui/SearchInput.jsx` — reuse as-is or extend only if the global dialog needs a small accessible behavior; existing page search must remain intact.
- `client/src/services/` — add `searchService.js` using the shared `apiClient`/`requestData` pattern.

**Backend files to add/modify:**

- Add `server/src/routes/searchRoutes.js`, `server/src/controllers/searchController.js`, `server/src/services/searchService.js`, and `server/src/validators/searchValidator.js`.
- Modify `server/src/app.js` to mount the route. Keep authentication and role scope on the backend.
- Reuse `userService.js` and `expenseService.js` search semantics where practical; do not broaden their existing page-level permissions as a side effect.
- Add focused tests in `server/tests/` for role matrix, user isolation, query validation, safe projection, and empty results.
- Update `docs/API_CONTRACTS.md`, `docs/FRONTEND_API.md`, and `docs/PROJECT_ARCHITECTURE.md` when an endpoint contract is approved and implemented.

**Database changes:** None are required for an initial implementation. Existing `User` and `Expense` collections contain searchable fields. Their current indexes cover some equality/sort patterns, but case-insensitive substring regex search may not use indexes efficiently at scale. Measure performance with realistic, non-sensitive test data before considering a text-search index or a different search backend.

## Part B — Notifications

### Existing frontend components

- `client/src/components/layout/AppLayout.jsx` renders a bell button with the accessible label “Notifications preview” and a static red dot. The button has no click handler, dropdown, unread count, or service call.
- `client/src/components/ui/Alert.jsx` is a dismissible presentation alert. It is not a persisted or user-specific notification component.
- The design preview mentions notifications in sample UI only; it is not connected to application events.

There is no notification service, hook, context, dropdown, or read/unread state in the application frontend.

### Existing backend support and expense events

- There is no `Notification` Mongoose model, notification route/controller/service/validator, or notification API.
- Expense submission in `server/src/services/expenseService.js` creates an expense with `PENDING` status. It does not create an event or notify a Manager.
- Manager approval and rejection update `status`, `reviewedBy`, `reviewedAt`, and (for rejection) `managerComment`. They do not create notifications.
- The current expense record stores one final review decision. Review-history/status endpoints expose that state, but they are read APIs, not notifications and do not track whether a user has read it.
- `Alert` components elsewhere show request feedback only and do not persist after the current UI state.

**Conclusion:** Notifications are only visual placeholders; none of the notification behavior is partially backed by a notification service or database state.

### Missing notification functionality

- Persisted recipient-specific notification records.
- Notification generation for expense submission and Manager approval/rejection.
- An authenticated inbox/list endpoint and unread count.
- Mark-one-read and mark-all-read actions.
- Frontend dropdown/list, unread badge, navigation to the related expense, loading/empty/error states, and refresh strategy.
- Retention, duplicate prevention, and behavior when a referenced pending expense is deleted.

### Recommended implementation architecture

Add a `Notification` collection and a server-owned notification service. Suggested minimal record: recipient User ObjectId, allow-listed event type (`EXPENSE_SUBMITTED`, `EXPENSE_APPROVED`, `EXPENSE_REJECTED`), related Expense ObjectId, `readAt` nullable date, and timestamps. Build display text in the UI from the event type and safe related resource data; do not persist receipt contents, expense descriptions, or copied employee profile data in notification payloads.

Add authenticated APIs for a paginated inbox/unread count, marking one notification read, and marking the recipient's notifications read. Every query and update must include `recipient: req.user.id`; never accept a recipient ID from the client. Validate notification IDs and pagination, project only safe fields, and ensure a caller cannot mark another user's notification as read.

Suggested contract (not implemented): `GET /api/v1/notifications?page=1&limit=20&unreadOnly=true`, `PATCH /api/v1/notifications/:id/read`, and `PATCH /api/v1/notifications/read-all`. Register the fixed `read-all` route before a parameter route if the chosen router shape could otherwise match it as an ID.

Create events only after the underlying expense operation succeeds. Submission should notify the active Manager account (the current model enforces a singleton Manager role); approval/rejection should notify the expense owner. Keep approval authorization Manager-only. Decide explicitly how a pending-expense deletion handles its submission notification, and make event creation idempotent to avoid duplicates if an operation is retried. For reliable atomicity, use a MongoDB transaction only where the deployment supports it; otherwise use an outbox/retry design rather than allowing notification failure to make a completed expense operation appear to have failed.

For delivery, begin with fetch-on-open plus modest polling while the dropdown is open (or another documented refresh interval). The repository has no WebSocket/SSE infrastructure; adding real-time delivery would add operational complexity and is not required for an initial persistent inbox. Poll endpoints should be bounded and should return only the current user's records.

### Notification files recommended for implementation

**Frontend files to add/modify:**

- Modify `client/src/components/layout/AppLayout.jsx` to replace the preview bell with a dropdown trigger, unread indicator, and accessible notification list.
- Add `client/src/services/notificationService.js` and a focused hook such as `client/src/hooks/useNotifications.js` for loading, marking read, and refreshing through the shared Axios client.
- Add a small notification list/dropdown component under `client/src/components/` if needed; do not repurpose `Alert` as the inbox data model.

**Backend files to add/modify:**

- Add `server/src/models/Notification.js`, `server/src/routes/notificationRoutes.js`, `server/src/controllers/notificationController.js`, `server/src/services/notificationService.js`, and `server/src/validators/notificationValidator.js`.
- Modify `server/src/app.js` to mount the authenticated routes and `server/src/server.js` to await notification model index initialization at startup.
- Modify `server/src/services/expenseService.js` at successful expense creation and successful approve/reject transitions to enqueue or persist the corresponding recipient event. Keep state transitions and existing Manager-only permissions unchanged.
- Add tests for event creation, recipient isolation, unread counts, read updates, missing/deleted expenses, idempotency, and notification failure behavior.
- Update `docs/DATABASE_SCHEMA.md`, `docs/API_CONTRACTS.md`, `docs/FRONTEND_API.md`, and `docs/PROJECT_ARCHITECTURE.md` after the contract and persistence behavior are implemented.

**Database changes:** Required. Add a `Notification` collection with a compound index such as `{ recipient: 1, readAt: 1, createdAt: -1 }` for recipient-scoped unread/list queries. Add an idempotency strategy (for example, a unique event key for recipient + event + expense) if event retries are possible. This review does not create the model or indexes.

### Notification security and permission requirements

- Derive the recipient from trusted server-side identity/workflow state, never request body/query fields.
- Scope inbox, unread count, and read mutations by the authenticated user ID. A notification ID alone must not grant access (IDOR protection).
- Only Managers receive pending-submission review alerts; only the submitter receives outcome alerts. Do not notify Admins of approval actions unless a separate approved product rule is defined; Admin is not an approver in the current workflow.
- Do not expose employee account credentials, receipt contents, private descriptions, or unrelated expense records in notification list payloads.
- Preserve backend role middleware; client role navigation is not authorization.
- Rate-limit or otherwise bound polling frequency and page size. Keep notification creation failures observable without returning internal details or changing an already-committed expense outcome unpredictably.

## Inspection references

- Shared navigation: `client/src/components/layout/AppLayout.jsx`
- Search input/table: `client/src/components/ui/SearchInput.jsx`, `client/src/components/ui/Table.jsx`
- Existing page search: `client/src/pages/AdminEmployeesPage.jsx`, `client/src/pages/MyExpensesPage.jsx`
- Employee search route/validation/service: `server/src/routes/userRoutes.js`, `server/src/validators/userValidator.js`, `server/src/services/userService.js`
- Expense search route/validation/service: `server/src/routes/expenseRoutes.js`, `server/src/validators/expenseValidator.js`, `server/src/services/expenseService.js`
- Report routes/filters: `server/src/routes/reportRoutes.js`, `server/src/validators/expenseReportValidator.js`
- Expense event mutations: `server/src/services/expenseService.js`, `server/src/controllers/expenseController.js`
- Current persisted models: `server/src/models/User.js`, `server/src/models/Expense.js`; no notification model is present.
