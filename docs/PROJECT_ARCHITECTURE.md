# Project architecture

Shekhawat FinTrack is organized as an npm workspace with separate `client` and `server` applications. The browser application owns presentation, routing, and HTTP calls. The API owns HTTP middleware, validation boundaries, business services, persistence, and Cloudinary/Gemini integrations. The current implementation includes authentication, employee and expense APIs, approvals, analytics/reports, AI features, and functional Admin employee management and organization settings pages.

## Frontend folders

- `src/components/layout`, `routes`, `ui`: shared structural, route-guard, and presentational components.
- `src/pages`: route-level screens.
- `src/features`: feature-specific UI such as expense submission.
- `src/hooks`, `context`: reusable React hooks and app-wide providers.
- `src/services`: API calls and external service adapters; UI components do not own HTTP configuration.
- `src/routes`: route declarations.
- `src/utils`, `constants`: shared frontend helpers and fixed values.

## Backend folders

- `src/config`: environment and infrastructure configuration, including the Mongoose connection.
- `controllers`: translate HTTP requests into service calls and responses.
- `services`: authentication and employee business operations, separate from HTTP controllers.
- `models`: Mongoose schemas and persistence models, including database-enforced singleton roles, organization settings, and recipient-scoped notifications.
- `routes`: URL and HTTP method declarations only.
- `middleware`: cross-cutting request handling, including centralized errors and 404s.
- `validators`: request input validation.
- `utils`, `constants`: focused shared server helpers and fixed values.
- `integrations/gemini`, `integrations/cloudinary`: isolated external service adapters.
- `tests`: automated Node test suite.

## Request flow and database

The client uses the centralized Axios instance in `client/src/services/apiClient.js`; its base URL comes from `VITE_API_BASE_URL` (default `http://localhost:5000/api/v1`). Express registers versioned routes under `/api/v1`, then not-found and centralized error middleware. Route files only connect paths to controllers.

`server/src/server.js` loads configuration, awaits `connectDatabase()` from `config/database.js`, and only then listens for HTTP traffic. Mongoose reads `MONGODB_URI`; connection failures prevent startup. The health endpoint reports Mongoose's current connection state.

## Local setup

1. Install Node.js 20.19+ or 22.12+ and npm.
2. From this directory, run `npm install`.
3. Copy `server/.env.example` to `server/.env`; set `MONGODB_URI` to a valid Atlas connection string. Configure `JWT_SECRET` with at least 32 random UTF-8 bytes and `ADMIN_SETUP_SECRET` with a separate random secret of at least 32 bytes before initializing the first Admin. `JWT_EXPIRES_IN` defaults to `15m` and accepts durations such as `30m` or `1d`. Configure external integration values only when those integrations are introduced. Keep `server/.env` out of version control.
4. In separate terminals, run `npm run dev:server` and `npm run dev:client`.
5. Open the Vite URL (normally `http://localhost:5173`).

The API waits for MongoDB and the User, BillImageCleanup, OrganizationSettings, and Notification model indexes before listening. This ensures declared indexes are ready before requests are accepted. Organization settings are a fixed-key singleton; absent settings use backward-compatible defaults. Admin-only GET/PATCH endpoints persist settings, and expense submission reads those settings before duplicate checks or bill-image uploads.

Notifications are persisted after successful expense submissions and Manager approval/rejection transitions. The unique recipient/type/expense index makes event writes idempotent. Authenticated notification APIs derive recipient scope from the current user and support paginated inbox reads, unread counts, and read updates. Notification write failures are logged safely and do not roll back or misreport already-committed expense operations; durable retry/outbox delivery is not implemented.

Global search is exposed through authenticated `GET /api/v1/search`. Its validator bounds query length, category selection, and per-category result counts. The search service scopes employee and expense results using the current role, returns safe suggestion projections, and resolves report matches from a fixed role-filtered catalog; it does not add a collection or invoke report aggregations.

The Help Center is a client-only `/help` page linked from the shared sidebar. It provides searchable, expandable FAQs and workflow guides filtered by the current role, including Admin-only employee-management and organization-settings instructions. It does not create support tickets or require backend routes or persistence.

The Admin settings page at `/admin/settings` is protected by the existing authentication and Admin role route guards. Its service uses the shared Axios client for the Admin-only GET/PATCH organization settings endpoints; backend authorization and validation remain authoritative.

The Employee Analytics screen is at `/employee/analytics`, protected by the USER route guard. It reuses the summary, category, and monthly analytics endpoints; the API applies employee identity scoping from the authenticated user. The screen maps supported date ranges into existing query parameters and does not add a separate analytics endpoint.

The API listens on port 5000 by default. Set `CLIENT_URL` to the exact frontend origin for CORS. Set `PORT` and `NODE_ENV` as needed. The client can override its API origin with `VITE_API_BASE_URL`; client-side variables are public and must never contain secrets.

## Gemini integration foundation

The server isolates the Google Gemini Developer API adapter under `server/src/integrations/gemini`. It uses Google's official `@google/genai` JavaScript SDK and creates a reusable `GoogleGenAI` client only when an AI service operation is requested. A missing `GEMINI_API_KEY` does not affect server startup; an attempted operation returns a controlled configuration error.

Configure `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in `server/.env`. The default model is `gemini-3.5-flash-lite`; model names are configurable so they can be changed as Google's supported models evolve. Create a Gemini Developer API key in [Google AI Studio](https://aistudio.google.com/app/apikey). Never put this key in a `VITE_` variable, frontend code, source control, logs, or API responses. Free-tier availability and rate limits vary by model, account, and region; review Google's [model documentation](https://ai.google.dev/gemini-api/docs/models), [pricing](https://ai.google.dev/gemini-api/docs/pricing), and [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) before relying on free usage.

| Server environment variable | Purpose | Default |
| --- | --- | --- |
| `GEMINI_API_KEY` | Secret credential for Gemini Developer API; server only | unset; AI operations return controlled 503 |
| `GEMINI_MODEL` | Gemini model name | `gemini-3.5-flash-lite` |
| `GEMINI_MAX_OUTPUT_TOKENS` | Global generated-token ceiling; accepted range 1–8,192 | `1024` |
| `GEMINI_MAX_PROMPT_CHARACTERS` | Maximum prompt characters; accepted range 1,000–100,000 | `30000` |

Set these in `server/.env` using `server/.env.example` as a placeholder reference. Do not commit the real `.env` or copy Gemini credentials into any `VITE_*` setting.

The generic text service caps prompts and generated output, uses conservative generation settings, normalizes text, and maps provider failures to safe application errors. `GEMINI_MAX_OUTPUT_TOKENS` sets the process-wide output ceiling (default 1,024; accepted range 1–8,192) and `GEMINI_MAX_PROMPT_CHARACTERS` sets the prompt ceiling (default 30,000; accepted range 1,000–100,000). Feature output caps are lower: estimator 900, insights 700, and manager summary 800 tokens. Calls use one provider attempt; application code does not automatically retry failed generations. Gemini SDK/provider text, prompts, and credentials are not logged or returned. Missing configuration does not prevent startup.

The authenticated AI estimator, expense insights, and Manager summary use separate routes, validators, controllers, and business services that reuse the shared Gemini service. All three endpoints allow at most five requests per authenticated user in a 15-minute window. Authentication, role checks, and Zod validation run before each limiter; invalid requests do not consume a Gemini generation. Identical in-flight requests are coalesced and only successful results are cached: estimator results for five minutes (up to 250 entries), insights for ten minutes (up to 250), and manager summaries for ten minutes (up to 150). Estimator cache keys include role and user ID; insight keys include role, user ID for employee scope, period, and current aggregate facts; manager summary keys include role, period, and aggregate facts. Empty insight and manager-summary datasets skip Gemini. The Manager summary composes existing expense report and analytics services for financial totals, monthly trends, category spending, department metrics, and employee ranking. Employee names and IDs are removed from the prompt. Mathematical figures remain backend facts separate from schema-validated advisory text. Manager summaries require MANAGER or ADMIN and do not affect expense submission or review. Expense amounts have no stored currency code, so reporting figures use stored amount units.

These success caches are process-local in-memory maps. They expire and trim entries in one server process, reset on restart, are not shared across instances, and do not provide distributed rate limiting or cache invalidation. Identical requests are coalesced only within one process. Multiple production workers therefore have independent limits and cache state; use shared infrastructure if organization-wide limits or cross-instance cache consistency become necessary.

Insights support current month, previous month, last three months, last six months, and current financial year. Project reporting uses UTC; until an organization-specific convention exists, current financial year means April through March. Manager reports follow the existing analytics contract, which currently permits organization-wide data for both MANAGER and ADMIN roles.

## Health check

With the server running, request `GET http://localhost:5000/api/v1/health` in Postman or a browser. A healthy API returns HTTP 200 and `{ success, message, data: { api, server, database, timestamp } }`. If MongoDB disconnects after startup, the endpoint returns HTTP 503 and reports the API as degraded. The server requires a valid MongoDB URI and a reachable database before it starts.
