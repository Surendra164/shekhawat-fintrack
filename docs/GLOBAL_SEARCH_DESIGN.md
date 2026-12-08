# Global Search Design

## Inspection summary

The shared header in `client/src/components/layout/AppLayout.jsx` currently renders a static “Search workspace” block and shortcut hint. It has no input behavior, query handling, result panel, or API call. `client/src/components/ui/SearchInput.jsx` is a reusable labeled input, and page-level search already exists independently on Admin employee management and the employee's expense list.

The existing project review in `docs/SEARCH_AND_NOTIFICATIONS_REVIEW.md` identified the same gap. This document updates that search finding against the current repository: employee and expense search exist behind their resource endpoints, while there is still no global search API or searchable report content endpoint.

## Existing functionality and reuse

| Area | Existing implementation | Reuse for global search |
| --- | --- | --- |
| Employees | `GET /api/v1/users` accepts `search` (up to 100 characters), pagination, and optional role. `userService.listEmployees()` does escaped, case-insensitive substring matching on full name, email, and department and excludes soft-deleted accounts. The route is Admin-only. | Reuse the literal matching and active-record/deletion policy. Do not call this Admin-only route on behalf of a Manager or broaden its route permissions. Extract or share a narrowly scoped query helper if useful. |
| Expenses | `GET /api/v1/expenses` accepts `search` (up to 100 characters), pagination and filters. `expenseService` escapes regex metacharacters and matches title/vendor. `createExpenseFilter()` scopes `USER` to their authenticated user ID; Manager/Admin can query across employee expenses, optionally by employee ID. | Reuse its escaped title/vendor semantics and trusted role scope. Do not accept a user ID or employee scope from the global-search request. Return a small suggestion projection rather than full `toSafeExpense()` data. |
| Reports | `GET /api/v1/reports/*` has role-protected report endpoints and structured filters such as employee ID, department, status, category, and dates. `expenseReportService` computes aggregates; there is no general text search, report catalog API, or persisted report document to search. | Treat “Reports” as discoverable report destinations, not as a new search over financial aggregates. Build a small server- or client-owned allowlisted catalog of report labels/keywords and role-safe paths. No report database/model or extra aggregation is needed. |
| Shared API | `client/src/services/apiClient.js` adds the bearer token and `requestData()` unwraps the standard API envelope. `authenticateToken` loads the current active user and role from MongoDB. | Use the shared Axios client in a new `searchService.js`; enforce role policy on the server using `req.user`. |

Relevant source includes `server/src/routes/userRoutes.js`, `server/src/validators/userValidator.js`, `server/src/services/userService.js`, `server/src/routes/expenseRoutes.js`, `server/src/validators/expenseValidator.js`, `server/src/services/expenseService.js`, `server/src/routes/reportRoutes.js`, `server/src/validators/expenseReportValidator.js`, `server/src/services/expenseReportService.js`, `server/src/models/User.js`, and `server/src/models/Expense.js`.

## Permission model

“Employee” below refers to the application's `USER` role.

| Search result | Admin | Manager | Employee (`USER`) |
| --- | --- | --- | --- |
| Employees | Search active, non-deleted employee accounts using name, email, department, and optionally employee ID. Return only the safe fields needed for a result and route to `/admin/employees`. | Optionally include employee suggestions because existing Manager reports expose employee name, employee ID, department, and designation. Match only these report-visible fields; do not reveal email, phone, status, or account-management data. Route to an existing Manager report that can identify the employee. | No directory results. Do not expose coworker identity through search. |
| Expenses | Search all expenses using title/vendor, following the existing Admin expense-list scope. | Search the existing Manager expense-list scope using title/vendor. Include only a compact expense suggestion and the employee identity fields already exposed by Manager expense/report APIs. | Search only expenses whose `user` is `req.user.id`, using title/vendor. Never let the caller supply or override the owner. |
| Reports | Search and navigate to Admin report destinations. | Search and navigate to Manager report destinations. | Do not return Admin/Manager reports. Offer only permitted personal analytics/expense destinations if those are intentionally classified as report results; never link to a protected report route. |

The current Manager report projection includes `fullName`, `employeeId`, `department`, and `designation`, while it removes email, phone, account status, credential, and internal fields. Any employee search suggestions for Managers must preserve that narrower projection. Existing Manager/Admin expense APIs have broader expense visibility than a USER's; the global endpoint must preserve the same role boundary and not derive scope from client parameters.

## Proposed API

Add one authenticated endpoint:

```http
GET /api/v1/search?q=taxi&types=employees,expenses,reports&limit=5
```

Mount it under `/api/v1/search` in `server/src/app.js`. Apply `authenticateToken` and strict query validation. A recommended query schema is:

- `q`: trimmed text, minimum 2 and maximum 100 characters; reject unknown fields and non-string values.
- `types`: optional comma-separated allowlist of `employees`, `expenses`, `reports`; default to the categories allowed for that role. Reject unknown categories. The parameter only narrows the server-approved categories; it never grants access.
- `limit`: optional positive integer, default 5 and maximum 10 results per category. Use one shared cap so a query cannot trigger unbounded reads.

The route calls a dedicated `searchController` and `searchService`. The service determines permitted categories from `req.user.role`, creates literal escaped case-insensitive matching, and applies authorization scope before returning results. It should use focused `User`/`Expense` queries or exported search helpers. Avoid calling `listEmployees()` directly for Managers because that method has Admin route semantics and returns more profile fields than a Manager suggestion should expose. Avoid coupling the search service to report aggregation: report results are a static allowlisted catalog.

### Suggested response

Use the standard `{ success, message, data }` envelope. Group results by category so the dropdown can render stable sections:

```json
{
  "success": true,
  "message": "Search results retrieved.",
  "data": {
    "query": "taxi",
    "groups": {
      "employees": {
        "items": [],
        "hasMore": false
      },
      "expenses": {
        "items": [
          {
            "type": "expense",
            "id": "6650a4e55c7f136950000001",
            "label": "Taxi to client meeting",
            "description": "Travel · 6 Dec 2026 · Pending",
            "href": "/employee/expenses/6650a4e55c7f136950000001"
          }
        ],
        "hasMore": false
      },
      "reports": {
        "items": [],
        "hasMore": false
      }
    }
  }
}
```

The example expense path is for a USER. The server should emit a path valid for the caller's role (for example, Manager results can link to `/manager/review-queue/:expenseId`; Admin results can link to an existing Admin expense/report surface). Prefer returning `type`, `id`, `label`, a short safe `description`, and an internal `href`; never return the source Mongo document. Employee result descriptions must use only the fields allowed in the permission table. Do not include expense descriptions, receipt metadata, manager comments, contact details, or protected User properties in suggestions.

### Bounded result strategy

Global search is an autocomplete/suggestion endpoint, so offset pagination is unnecessary in the top-bar flow. Return at most `limit` suggestions per selected category and fetch `limit + 1` internally to set `hasMore`; avoid expensive exact total counts. This bounds response size while keeping employee, expense, and report matches visible together. “See all” can navigate to the existing module with the query applied. If a later full-result page is required, add explicit per-category `page`/`limit` parameters or a cursor for that module rather than a single offset across differently ranked categories. The current employee and expense pages already use page-based pagination, but do not currently initialize their search state from the URL, so that deep-link behavior would be a separate frontend enhancement.

Return an empty category with `items: []` and `hasMore: false`; a query that matches nothing is a successful 200 response. Invalid input returns 400, missing/invalid authentication 401, and roles outside the supported set 403. Do not leak distinctions about records outside the caller's scope.

## Report catalog

The initial report result catalog can include the routes already present in `client/src/routes/AppRoutes.jsx`:

- Admin and Manager: expense reports, employee reports, department reports, monthly/yearly reports, and financial summary, with the corresponding role-prefixed path.
- Employee: personal expense analytics or personal expense/review-status pages only if product terminology treats them as report destinations.

Match query text against curated labels and synonyms (for example, “monthly”, “yearly”, and “period” for the period report). Keep the catalog role-filtered before matching. Do not inspect or summarize report data in search, and do not return a path that is inaccessible to the current role.

## Frontend implementation plan

1. Replace the static header placeholder in `client/src/components/layout/AppLayout.jsx` with an accessible search trigger/input and result panel for desktop and mobile.
2. Add `client/src/services/searchService.js` using the shared `apiClient` and `requestData` pattern.
3. Debounce short queries, cancel or ignore stale requests, and clear query/results when the user logs out or changes role. Do not send queries shorter than the API minimum.
4. Support keyboard activation (including the displayed shortcut), arrow-key selection, Enter, and Escape. Use an accessible combobox/listbox pattern, visible focus, loading/error/empty states, and dismissal on outside click or route navigation.
5. Navigate only using server-returned internal paths, but keep route guards as defense in depth; backend search permissions remain authoritative.
6. Reuse `SearchInput` only if its accessible input props fit the combobox; preserve page-level employee/expense search behavior.

## Backend implementation plan

1. Add `server/src/routes/searchRoutes.js`, `controllers/searchController.js`, `services/searchService.js`, and `validators/searchValidator.js`; mount the authenticated route in `server/src/app.js`.
2. Build the category allowlist from the authenticated role; intersect optional requested categories with that allowlist.
3. Reuse escaped literal matching and the existing expense owner scope. Implement separate safe projections for Admin, Manager, and USER rather than returning `toSafeUser()` or `toSafeExpense()` wholesale.
4. Search active, non-deleted employee accounts only. For Manager employee suggestions, constrain fields to report-visible identity and avoid email/phone/status. For USER, omit the directory category.
5. Represent report matches using a role-filtered static catalog; do not add a report model or new aggregation query.
6. Apply fixed limits, stable ordering, safe link construction, and no arbitrary client-supplied Mongo filters or owner IDs.
7. Add focused automated tests for strict query validation, escaping, role/category matrix, User expense isolation, Manager/Admin scope, deleted/inactive user handling, safe projections, allowed result paths, per-category caps, `hasMore`, and no-match results. Do not use live API tests for this inspection task.
8. Document the endpoint in `docs/API_CONTRACTS.md`, service mapping in `docs/FRONTEND_API.md`, and route responsibility in `docs/PROJECT_ARCHITECTURE.md` when implemented.

## Data and performance considerations

No database collection or dependency is required. Existing User and Expense data provide the searchable fields. The User model has indexes on email, employee ID, full name, and department; Expense indexes are primarily for owner/status/category/date queries, not substring title/vendor search. Escaped case-insensitive substring regexes are consistent with existing page search but may scan many records at scale. Keep result caps and role scopes, observe query latency on representative data, and consider a dedicated search index only if measured performance warrants it. Do not add unbounded counts or broad multi-field matching to the initial dropdown endpoint.

## Inspection references

- Shared placeholder: `client/src/components/layout/AppLayout.jsx`
- Reusable input: `client/src/components/ui/SearchInput.jsx`
- Existing employee search UI/API: `client/src/pages/AdminEmployeesPage.jsx`, `client/src/services/employeeService.js`
- Existing expense search UI/API: `client/src/pages/MyExpensesPage.jsx`, `client/src/services/expenseService.js`
- Role routes: `client/src/constants/roles.js`, `client/src/routes/AppRoutes.jsx`
- Backend mounts and authorization: `server/src/app.js`, `server/src/routes/userRoutes.js`, `server/src/routes/expenseRoutes.js`, `server/src/routes/reportRoutes.js`
- Existing validators/services/models: `server/src/validators/userValidator.js`, `server/src/validators/expenseValidator.js`, `server/src/validators/expenseReportValidator.js`, `server/src/services/userService.js`, `server/src/services/expenseService.js`, `server/src/services/expenseReportService.js`, `server/src/models/User.js`, `server/src/models/Expense.js`
