# Organization Settings implementation review (pre-implementation baseline)

> This review records the state before the backend settings implementation. The backend now has a singleton `OrganizationSettings` model and Admin-only GET/PATCH endpoints at `/api/v1/organization-settings`; expense submission settings and the configured financial-year period are integrated. The Admin frontend page remains a placeholder. See `ORGANIZATION_SETTINGS_DESIGN.md` for the design decisions and `API_CONTRACTS.md` for the current contracts.

## Finding

The current backend does **not** support persistent organization settings. There are no organization/company settings routes, controllers, services, validators, or settings model. No organization settings can currently be read or updated through an API.

The frontend `/admin/settings` route is protected by the existing Admin role guard, but it renders `ModulePlaceholderPage`. The navigation also marks Settings as “Soon.” This is a placeholder only; it does not read or save settings.

## Inspected implementation

- Express mounts only the health, auth, users, expenses, reports, and AI route modules under `/api/v1` (`server/src/app.js`). None contains settings endpoints.
- Existing User APIs manage employee accounts and profile fields. They do not model company-level configuration. They are Admin-only, but using employee profile fields as organization settings would be incorrect.
- Mongoose models are `User`, `Expense`, and internal `BillImageCleanup`. There is no Organization or Settings model.
- Zod validators cover auth, employee, expense, analytics/report, and AI payloads. There are no settings validators.
- `server/src/config/env.js` reads deployment/runtime values such as database URI, CORS origin, JWT configuration, Cloudinary configuration, and Gemini configuration from environment variables. These are server operation settings/secrets, not an Admin-editable organization settings API. They are not returned by an endpoint or intended to be changed from the browser.
- Expense records do not store a currency code. Reporting describes amounts as stored units. The financial-year convention (April through March, UTC) is currently documented/implemented in reporting logic, not exposed as an editable organization preference.
- `client/src/routes/AppRoutes.jsx` places `/admin/settings` inside both `ProtectedRoute` and the Admin-only `RoleBasedRoute`. The route has front-end access control, but no settings behavior. Server-side authorization would still be required for any future API.

## Existing settings capabilities

| Capability | Current support | Reason |
| --- | --- | --- |
| Read company name, logo, address, or contact details | No | No organization settings model or endpoint. |
| Update company profile | No | No update endpoint or persisted company profile. |
| Read or change default currency | No | Expense documents have no currency field; no organization preference exists. |
| Read or change timezone / financial year | No | Current reporting convention is code-defined; no settings API exists. |
| Configure expense policy, limits, categories, or approval rules | No | No organization-level policy model or configuration API. Existing categories and validation rules are application code. |
| Change deployment secrets or integration configuration | No | Runtime values are loaded from server environment variables. There is no browser/API management path, and secrets must remain server-side. |
| Manage employee profile/status | Yes, but this is not organization settings | Admin-only `/api/v1/users` APIs manage individual employee accounts. |

## API contracts and permissions

There are no organization-settings API contracts or settings-specific backend permissions to document. The existing frontend route is Admin-only, but that does not imply an API exists. The User management endpoints are separately documented in `API_CONTRACTS.md` and must not be treated as company settings.

## Minimum backend work needed before a settings UI

No settings backend changes were made in this review. Before implementing settings, confirm the product requirements and choose a deliberately small persisted scope. For an initial company-profile/preferences feature, the minimum backend foundation would be:

1. A singleton organization-settings persistence model/document with only approved fields and defined defaults. Candidate fields such as display name, contact information, timezone, currency, or financial-year start require product-owner decisions; none are assumed or implemented by this review.
2. Admin-authorized read and update endpoints (for example `GET /api/v1/settings` and `PATCH /api/v1/settings`), strict Zod validation, and an allow-list of editable properties. Do not include database credentials, JWT secrets, Cloudinary credentials, or Gemini keys.
3. A service/controller and safe response projection, with defined first-run/default behavior and protection against client mass assignment.
4. Automated tests for Admin versus non-Admin access, validation, defaults, persistence, and disallowed secret/protected fields.
5. Updated API, schema, and frontend contract documentation before wiring the existing placeholder to the service.

Organization-specific expense limits, category management, approval policy, or employee-facing preferences should be separate requirements; they can change business rules and should not be bundled into a generic settings document without explicit scope.

## Verification performed

This was a static implementation review. No database, HTTP, Postman, Cloudinary, or Gemini operation was performed. No code, schema, authentication, or business logic was changed. Automated test/build results are reported in the implementation-review response.
