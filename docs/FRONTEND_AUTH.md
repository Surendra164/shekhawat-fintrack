# Frontend authentication behavior

The client follows the existing API contract:

- `POST /api/v1/auth/login` accepts `{ "email": "...", "password": "..." }` and returns `{ "success": true, "data": { "token": "...", "user": { ...safe profile... } } }`.
- On successful login, the client stores the returned bearer JWT and calls `GET /api/v1/auth/me` to confirm the active account and initialize the current user from the server's safe profile.
- `/api/v1/auth/me` returns `{ "success": true, "data": { "user": { "id", "fullName", "email", "employeeId", "department", "designation", "phoneNumber", "role", "status", "createdAt", "updatedAt" } } }`.
- The API signs JWTs using `JWT_EXPIRES_IN`, which defaults to `15m`. The login response does not include a separate expiry field. The client relies on `/me` and subsequent API responses to discover an expired, revoked, or otherwise invalid token.

## Browser storage choice

The bearer token is stored in `sessionStorage` under `shekhawat-fintrack.access-token`. This survives a reload in the same tab but is cleared when the tab's session ends, and it is not shared with other tabs. The current user is held in React memory and is fetched again from `/auth/me` after reload. Passwords are never persisted. If browser storage is unavailable, the token remains in memory for the current page session only.

`sessionStorage` is readable by JavaScript and therefore remains exposed to a successful cross-site scripting attack; it is not equivalent to an HttpOnly cookie. A future backend and deployment change could use a Secure, HttpOnly, SameSite cookie with CSRF protections. The current backend contract requires bearer tokens, so this client uses tab-scoped session storage and avoids placing tokens in URLs or logs.

Logout clears the token from session and memory storage, clears the current user, and navigates to `/login`. There is no server logout endpoint in the current API, so client logout does not invalidate an already issued JWT server-side. Existing backend account status and token-version checks continue to invalidate tokens when an account is deactivated or removed.

## Route access

Protected route elements wait for authentication initialization, preserve the requested location when sending an unauthenticated visitor to `/login`, and show a loading indicator while `/auth/me` resolves. `RoleBasedRoute` uses the backend role values `ADMIN`, `MANAGER`, and `USER`; unauthorized authenticated users go to `/403`. Successful login honors a saved internal destination only when it is in that role's route allow-list. Otherwise it goes to the user's landing route: `/admin/dashboard`, `/manager/dashboard`, or `/employee/dashboard`.

The sidebar is filtered to the current role for usability. These client route guards and hidden links are only presentation controls; backend authentication and authorization remain authoritative.
