# Frontend–backend integration review

## Scope

Compared the frontend API services and their page/hook consumers with `docs/API_CONTRACTS.md`, `docs/FRONTEND_API.md`, the Express route registrations, controllers, validators, authentication middleware, and the React Router configuration. This was a static implementation review; no HTTP requests, MongoDB workflows, or Gemini calls were made.

## Findings

### Confirmed request/response mismatches

None found in the implemented service-to-route mappings or in the response properties used by the wired expense, approval, analytics, report, and AI screens.

### Coverage gaps (not contract mismatches)

- The Admin employee page is still a `ModulePlaceholderPage`. Employee CRUD services exist and map to the Admin-only `/users` endpoints, but the current page does not expose those operations.
- `getEmployeeExpenseAnalytics` is implemented in the frontend analytics service and has a matching Manager/Admin backend route, but the current screens do not consume it.
- The shared API error normalizer maps the documented HTTP statuses, validation issue arrays, and network failures to safe messages. AI screens display the server's safe response message directly and use a generic fallback for a network failure. Backend 500 responses are deliberately generic.

These are existing scope/coverage choices; this review did not add UI features or change the authentication architecture.

## Areas reviewed

- All frontend service modules: authentication, employee, expense, approval, analytics, reports/exports, and all three AI features.
- Axios base URL, bearer-token injection, multipart header handling, envelope unwrapping, status normalization, and 401 session-expired event handling.
- Login, `/auth/me`, session storage, logout, protected routes, role guards, role navigation, and role-aware post-login redirects.
- Expense submission/edit/delete payloads and pending-only UI actions; manager queue, detail, approve/reject payloads; employee review status/history response consumption.
- Expense, employee, department, monthly/yearly, and financial-summary report filters, pagination, sorting, and aggregate shapes; CSV/XLSX blob downloads and `Content-Disposition` filename handling.
- Estimator body and structured result fields; insight query and facts/AI response fields; Manager summary body, response fields, and role access. No Gemini key is present in frontend code or Vite configuration.
- Backend auth/role middleware, strict validators, response envelopes, and safe error messages.

## Issues fixed

No confirmed implementation mismatches required a code fix. No business logic, authentication behavior, database schema, or dependencies were changed.

## Files modified

- `docs/FRONTEND_BACKEND_INTEGRATION_REVIEW.md` (this review)

## Verification

- Server automated tests: **161 passed, 0 failed** (`npm.cmd test --workspace server`).
- Backend syntax: **62 JavaScript files passed** `node --check`.
- Frontend production build: **passed** with `npm.cmd run build -- --configLoader runner` from `client`.
- No lint or separate frontend static-check script is defined in the package manifests. The production build provided the available frontend compile check.

The default Vite build invocation hit an esbuild access-denied error while resolving the config in this restricted workspace. Running the same Vite build with its `runner` config loader completed successfully; no Vite configuration change was needed.

## Remaining live-testing requirements

- Verify browser login/session restoration, invalid/expired token handling, and role redirects against a running local backend.
- Exercise expense upload/update/delete and manager review actions against a dedicated test database, including actual multipart behavior and post-mutation page refreshes.
- Compare report filter results and downloaded CSV/XLSX contents against the live API for the same filters.
- Exercise live AI response rendering, safe provider errors, and rate-limit messages only when explicitly using a controlled test environment. No Gemini request was made for this review.

These checks are outside this implementation-only review and require the local services and test accounts to be available.
