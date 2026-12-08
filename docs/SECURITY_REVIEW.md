# Security and reliability review

## Scope and result

Reviewed the actual backend routes, controllers, validators, models, authentication and authorization middleware, database and environment configuration, Cloudinary/Gemini adapters, React API client, protected routes, dependency manifests, and the architecture/schema/API/frontend documents. No live API, Postman, MongoDB, or Gemini requests were made.

No Critical or High severity authorization bypass, IDOR, mass-assignment, credential-return, or Gemini-key exposure was found in the inspected implementation. The concrete issues below were fixed.

## Issues discovered and fixed

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium | Multipart upload accepted up to 20 text fields at 1 MiB each before schema validation, allowing an authenticated upload request to buffer about 20 MiB of unnecessary field data in memory. | Limited uploads to 9 text fields, 10 total parts, 8 KiB per field, one file, and the existing 5 MiB file maximum. The valid expense form fits these limits. |
| Low | Admin employee-list `page` had no upper bound. `limit` was capped, but a very large page offset could still cause expensive database work or driver errors. | Capped `page` at 1,000,000 and documented the contract. |
| Medium | Generic 500 handling and startup failure handling logged the complete error object/message. Database or driver errors can include connection details, and stacks can include internal data. | Generic server and startup logs now include only a validated error name and short code; arbitrary messages and stack traces are omitted. Client responses were already generic for status 500. |

Focused tests were added for the multipart parser limits, upload signature validation, employee page boundary, and error diagnostic redaction.

## Remaining risks by severity

| Severity | Risk | Deployment consideration |
| --- | --- | --- |
| Medium | A same-origin XSS can read the bearer JWT from `sessionStorage`. | No XSS sink was identified in the reviewed UI, but set CSP on the frontend host and maintain output escaping/dependency hygiene. |
| Medium | Login and AI limits plus AI caches are process-local. Multiple instances can multiply effective quotas and do not share cache state. | Use a shared limiter store when horizontally scaling if these limits are security or cost controls. |
| Medium (policy confirmation) | Manager reporting, pending approvals, analytics, and AI summaries are organization-wide. | This is the current contract; confirm that it matches intended employee-data visibility before production. |
| Low | Git metadata was unavailable, and the online npm advisory endpoint could not be reached. | Tracked status/history and current registry advisory data remain unverified; see manual actions. |

## Authentication and authorization

- JWT verification pins `HS256`; `jsonwebtoken.verify` enforces the signed token's expiration. Authentication also requires a string subject and integer `tokenVersion`, then reloads the active, non-deleted user and compares the current token version. Role checks use the database-loaded role. A forged, malformed, incorrectly signed, expired, inactive-account, or stale-version token is rejected with 401.
- Server startup refuses a missing or shorter-than-32-byte `JWT_SECRET`. Admin bootstrap separately requires a configured setup secret of at least 32 bytes and compares it with a timing-safe digest comparison. The login request is IP rate-limited; bootstrap has its own IP limit.
- Passwords are bcrypt hashed with 12 salt rounds, validated to at least 12 characters and at most 72 UTF-8 bytes. Invalid email/password and inactive-account login outcomes share the same 401 response. Safe user projections omit the password, token version, and soft-delete metadata.
- Employee routes require Admin. Expense routes authenticate before route handling, and writes are limited to `USER`; user expense reads and mutations query by both expense ID and authenticated user ID. Attempts to access another user's expense resolve as 404. Approval queue/details/decisions require `MANAGER`; report endpoints require `MANAGER` or `ADMIN`; AI route roles match their contracts. These are enforced server-side; React route guards are supplementary.
- No IDOR or protected-field mass-assignment issue was found. Strict Zod schemas reject owner, status, reviewer, credentials, and other protected properties. Employee and expense IDs are validated before database operations. Filters are scalar/enum/date validated, user search text is regex-escaped, sort fields are allow-listed, and page sizes are capped.
- Browser JWTs are stored in `sessionStorage` with an in-memory fallback. This reduces persistence after the tab/session ends, but any successful same-origin XSS can read and exfiltrate the bearer token. Keep the frontend free of unsafe HTML injection, set a restrictive Content Security Policy on the frontend host, and use HTTPS. A server-side `HttpOnly` cookie architecture would reduce JavaScript access but is a separate architectural change and was not introduced here.

## Input, database, and error handling

- Request bodies and query strings use strict Zod object schemas. Amounts must be finite, positive, and below the documented ceiling; date-only values are calendar-validated and future expense dates are rejected. Sorting and query fields are constrained; unknown properties are rejected.
- Employee pagination is now bounded; list limits are already capped. Export row count is separately limited and returns 413 rather than silently truncating.
- MongoDB operators cannot be supplied as arbitrary filter objects through the validated routes. Mongoose models also constrain enums, required fields, sizes, and references.
- Client-facing 500 responses use a generic message. Validation responses contain field-level safe messages; provider messages are mapped to fixed safe errors. Generic server logs no longer print arbitrary error messages/stacks.

## File upload and Cloudinary

- Uploads require an authenticated `USER` role and use in-memory buffering bounded to one JPEG/PNG/WebP-signature-checked file of at most 5 MiB. The backend checks file bytes rather than trusting extension or client MIME; the Cloudinary public ID is generated server-side and uploads use secure URLs. The internal `publicId` is included in ordinary expense responses (`toSafeExpense`) per the current API contract, while review queue and report projections omit it; it is an asset identifier, not a Cloudinary credential.
- The form parser field limits were reduced to match the strict expense schemas. Replacement/removal and deletion stage image cleanup records and retain failures for retry. Cloudinary credentials stay in server environment configuration; logs scrub credential-like values.
- No OCR or additional file-processing dependency is used. A deployment should still set request/concurrency limits at its reverse proxy because per-request file caps do not bound aggregate concurrent memory use.

## Gemini AI

- The Gemini key is read only by server integration code; a scan of non-environment project files found no key-shaped credentials. No `GEMINI_*` key is configured in frontend code or Vite configuration.
- AI routes authenticate, authorize, validate, and rate-limit before generation. Employee insights use authenticated employee scope; Manager/Admin report scope is organization-wide as documented. Manager prompts use aggregates and omit employee names and IDs. Estimate requests contain trip fields only.
- Prompt size, generated token count, MIME/schema, and feature-specific response structure are bounded. Generated responses are parsed and schema/consistency checked before use. React renders returned text as text; it is not inserted as HTML. AI features do not mutate expenses or make approval decisions. Provider errors map to safe application messages and do not log provider text or prompt content.
- Managers currently receive organization-wide queue, analytics, reports, and summary visibility; there is no department-level manager scope. This matches the current route/API contracts, but the organization should explicitly confirm this access policy before production if managers should only see their own department.

## Environment, deployment, and dependencies

- `.gitignore` excludes `.env` and `.env.*` while allowing `.env.example`; the example contains blank secret values. A local `server/.env` exists and has secret-bearing settings populated; its values were not printed. The project directory has no usable Git metadata, so tracked-file status and Git history could not be verified. A scan of non-environment project files found no targeted API-key, credentialed Mongo URI, private-key, or JWT-shaped secret patterns.
- **Credential rotation:** no credential was found in the scanned source files, so this review does not identify a specific credential for rotation. Because Git history could not be inspected, manually scan the repository history/remotes before publishing; rotate MongoDB, JWT, Admin setup, Cloudinary, or Gemini credentials if any were ever committed or shared.
- CORS uses the configured `CLIENT_URL` (local default is localhost), Helmet is enabled, JSON bodies are limited to 1 MiB, and Morgan request logging is development-only. Production must set an exact trusted frontend origin and `NODE_ENV=production`, terminate TLS, avoid trusting arbitrary forwarded IP headers, and protect logs and environment secrets.
- Login, bootstrap, and AI rate limiters and AI result caches are process-local. With multiple workers/instances, each worker has its own counters and caches; effective rate limits can multiply and cache behavior is not shared. Use a shared limiter/cache store for horizontally scaled production if limits must be organization-wide.
- Non-destructive `npm audit --offline` reported **0 advisories across 335 dependencies**. The online npm audit advisory request failed because the registry endpoint was unavailable in this environment, so current advisory freshness could not be verified. Re-run `npm audit` in CI or another environment with registry access before deployment. No dependency upgrades were made.

## Files changed

- `server/src/middleware/expenseUpload.js`
- `server/src/utils/safeErrorLog.js`
- `server/src/middleware/errorHandler.js`
- `server/src/server.js`
- `server/src/utils/verifyAccessToken.js`
- `server/src/utils/safeErrorLog.js`
- `server/src/validators/userValidator.js`
- `server/tests/securityHardening.test.js`
- `docs/API_CONTRACTS.md`
- `docs/SECURITY_REVIEW.md`

## Verification

- Server automated suite: **166 passed, 0 failed**.
- Backend syntax check: **64 JavaScript files passed** `node --check`.
- Frontend production build: **passed** using Vite's runner config loader.
- New security hardening tests: malformed, expired, wrongly signed, and non-HS256 JWTs; multipart limits/signature validation; bounded page range; and safe error diagnostics all passed.

## Manual actions before deployment

1. Verify Git history and remote branches for secrets; rotate any credential that was committed or shared.
2. Re-run online `npm audit` and review advisories with fresh registry data.
3. Set strong independent production secrets, a least-privilege TLS MongoDB URI, exact `CLIENT_URL`, `NODE_ENV=production`, and HTTPS at the edge. Keep `.env` outside artifacts and restrict secret/log access.
4. Confirm whether MANAGER access is organization-wide or should be department-scoped.
5. For multiple instances, configure shared rate-limit storage and decide whether shared AI caches are required. Add reverse-proxy request and concurrency limits for uploads.
6. Conduct controlled browser/API integration checks against a dedicated non-production database and test AI provider configuration before enabling these flows for users.
