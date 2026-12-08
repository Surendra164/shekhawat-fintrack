# Authentication and employee API testing (Postman)

Use the API base URL `http://localhost:5000/api/v1`. First configure `JWT_SECRET` with at least 32 random UTF-8 bytes and `ADMIN_SETUP_SECRET` with a separate random secret of at least 32 bytes in `server/.env`. Restart the server after changing environment variables. Never commit or share those values.

For authenticated calls, set `Authorization` to `Bearer <token>`. Every response uses `{ "success", "message", "data" }`.

## Setup and normal flow

1. **Initialize Admin once** — `POST /auth/bootstrap-admin`; header `ADMIN_SETUP_SECRET: <value of server/.env ADMIN_SETUP_SECRET>`; JSON body:

   ```json
   {
     "fullName": "Finance Administrator",
     "email": "admin@company.com",
     "password": "SecurePassword123!",
     "employeeId": "EMP000",
     "department": "Finance",
     "designation": "Administrator"
   }
   ```

   Expect 201. The response has a safe employee profile and no password hash. A second attempt returns 409.

2. **Admin login** — `POST /auth/login`; body `{"email":"admin@company.com","password":"SecurePassword123!"}`. Expect 200; save `data.token` as `adminToken` in a local Postman environment.

3. **Create the Manager** — `POST /users`, Bearer `adminToken`, body:

   ```json
   {
     "fullName": "Rahul Sharma",
     "email": "manager@company.com",
     "password": "SecurePassword123!",
     "employeeId": "EMP001",
     "department": "Finance",
     "designation": "Finance Manager",
     "role": "MANAGER"
   }
   ```

   Expect 201. Save the returned employee `id` as `managerId`.

4. **Create a User** — `POST /users`, Bearer `adminToken`, same profile structure with `"role":"USER"`; use unique email and employee ID. Expect 201; save `data.employee.id` as `userId`.

5. **List employees** — `GET /users?page=1&limit=20&search=finance&role=USER`, Bearer `adminToken`. Expect 200 and pagination metadata. Also try `name`, `email`, and `department` query filters.

6. **Employee detail** — `GET /users/{{userId}}`, Bearer `adminToken`. Expect 200; response must not contain `password`, `tokenVersion`, or `deletedAt`.

7. **Profile update** — `PATCH /users/{{userId}}`, Bearer `adminToken`, body `{"department":"Product Engineering","phoneNumber":"+1-555-0100"}`. Expect 200. Add `role` or `email` to the request to confirm strict validation returns 400.

8. **Current profile** — `GET /auth/me`, Bearer `adminToken`. Expect 200 with the Admin safe profile.

9. **Deactivate/reactivate** — `PATCH /users/{{userId}}/status`, Bearer `adminToken`, body `{"status":"INACTIVE"}`; expect 200. The User's previous token (if logged in) must then return 401. Reactivate with `{"status":"ACTIVE"}`; expect 200, then require a fresh login.

10. **Soft-delete a regular User** — `DELETE /users/{{userId}}`, Bearer `adminToken`. Expect 200; their record is retained as inactive and omitted from ordinary listing. A previously issued token returns 401.

## Negative and security cases

- **Unauthorized:** call `GET /auth/me` without a token or with a malformed/expired token → 401.
- **Invalid credentials:** login with a wrong password or unknown email → same generic 401 message.
- **Inactive access:** deactivate a User, then call `/auth/me` with the old token → 401.
- **Role authorization:** Manager or User token on `/users` → 403. No employee creation is available to Manager/User.
- **Privilege escalation:** attempt `POST /users` with `"role":"ADMIN"`, or try to patch a role → 400; create routes never accept Admin.
- **Duplicate email / employee ID:** create a second account with either value → 409 from MongoDB unique indexes.
- **Duplicate Admin:** repeat bootstrap after success → 409 (wrong setup secret → 401).
- **Duplicate Manager:** create another Manager → 409 from the singleton unique index.
- **Concurrent singleton creation:** after Admin bootstrap, send two Manager-create requests at once with distinct emails and employee IDs. At most one returns 201; the other returns 409. For bootstrap, send two valid bootstrap requests simultaneously against an uninitialized database: the unique index allows at most one 201.
- **Protect singleton roles:** `DELETE` on Admin or Manager → 409. Attempting to deactivate the only active Manager → 409. Attempting to deactivate the authenticated Admin itself → 400.
- **Rate limit:** send more than 10 login requests from the same IP within 15 minutes → 429.
- **Validation:** invalid email/password, malformed ID, extra body fields, or invalid status → 400.

The first Admin initialization is a one-time database operation. Use a development/test database when exercising bootstrap or creating test employees; no automated test framework is currently configured.
