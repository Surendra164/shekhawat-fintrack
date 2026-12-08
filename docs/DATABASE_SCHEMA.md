# Database schema

The application persists user identities, expenses, and user-specific notifications in the `User`, `Expense`, and `Notification` collections. `BillImageCleanup` is an internal retry queue for Cloudinary cleanup, not an employee or expense history collection.

## User

- Profile: `fullName`, normalized lowercase `email`, optional `employeeId`, `department`, `designation`, optional `phoneNumber`.
- Credentials and access: bcrypt `password` hash (excluded from normal queries), `role` (`ADMIN`, `MANAGER`, `USER`), `status` (`ACTIVE`, `INACTIVE`), and `tokenVersion` (excluded from normal queries).
- Singleton constraint: a MongoDB unique partial index on `role` includes only `ADMIN` and `MANAGER`; regular `USER` documents are excluded. This enforces one account per singleton role directly at the database layer, including concurrent creates and writes that bypass Mongoose hooks.
- Retention: `deletedAt` is set for deleted regular User accounts. Rows are soft deleted and remain available for future historical references.
- Timestamps: `createdAt` and `updatedAt` are managed by Mongoose.

Unique indexes protect email, supplied employee IDs, and singleton roles. `server/src/server.js` waits for `User.init()` after connecting so those declared indexes are built before the API starts accepting requests. Existing conflicting records will prevent startup until they are reconciled.

JWTs are not stored in MongoDB. The signed token carries a subject, role claim, and token version; authorization uses the employee's current role and status loaded from MongoDB.

## OrganizationSettings

One singleton document uses the fixed string `_id: "organization"`; no document means effective defaults are returned by the API. It stores `companyDetails` (`companyName`, `contactEmail`, `contactPhone`), `expenseSubmission` (`enabled`, `maxAmount`), `receiptRequirements` (`requiredForAll`, nullable `requiredAboveAmount`), `financialYear.startMonth`, `revision`, and `updatedBy -> User`. Mongoose timestamps provide `createdAt` and `updatedAt`. Default values preserve existing behavior: blank company name, optional contact fields, submissions enabled, maximum 10,000,000, receipts optional, and financial year beginning in April (month 4). The configured expense maximum cannot exceed the existing hard maximum; receipt threshold cannot exceed that configured maximum. Approval roles are not configurable; approval remains Manager-only.

The model exposes no environment credentials. API projections allow-list settings and a safe updater identity. Settings are only read or changed through Admin-authorized endpoints.

Global search uses the existing `User` and `Expense` collections and introduces no schema or index changes. Its escaped, case-insensitive substring matching may scan records; the API bounds each category and should be monitored for query latency as data grows.

## Expense

Each document references its submitting employee through required `user: ObjectId -> User`. `reviewedBy` is an optional `ObjectId -> User` reference; `reviewedAt` and `managerComment` store the current review decision metadata. The implemented review workflow permits a single transition from `PENDING` to `APPROVED` or `REJECTED`; it does not maintain a multi-event audit history.

Expense records include a trimmed `title`, required `category`, positive `amount` capped by the lower of the configured Organization Settings maximum and the hard maximum of 10,000,000, required non-future `expenseDate`, optional `description` and `vendor`, required `paymentMethod`, and `receiptNumber` defaulting to `null` when omitted. No receipt number is generated. `billImage` is optional unless current submission settings require it; it embeds Cloudinary `publicId`, an HTTPS `secureUrl`, and optional `format`, `width`, `height`, and `bytes` metadata. Status defaults to `PENDING` and is restricted to `PENDING`, `APPROVED`, or `REJECTED`.

Timestamps are enabled. Indexes support employee/date, status/date, category/date, and reviewer lookups. There is deliberately no unique index on employee, amount, or date: two legitimate expenses may share those values. The amount maximum is a model-level safety ceiling; the company currency and policy limits are not defined in this step.

## Notification

Each notification belongs to one required `recipient: ObjectId -> User` and references one required `relatedExpense: ObjectId -> Expense`. Supported types are `EXPENSE_SUBMITTED`, `EXPENSE_APPROVED`, and `EXPENSE_REJECTED`. `title` and `message` are server-generated, bounded strings; they do not copy receipt contents, expense descriptions, or employee profile data. `readAt` is `null` until read, then stores the read timestamp. Mongoose timestamps provide `createdAt` and `updatedAt`.

Indexes support recipient/read/creation-time inbox queries and recipient/creation-time ordering. A unique `{ recipient, type, relatedExpense }` index prevents duplicate notifications for the same expense event and recipient. `server/src/server.js` waits for `Notification.init()` before accepting requests.

Notification inbox, unread-count, mark-one-read, and mark-all-read operations always scope by the authenticated recipient. Expense submission notifies the active singleton Manager; approval/rejection notifies the submitting employee. Notification persistence is attempted after the expense mutation and failures are safely logged without turning a committed expense mutation into an apparent API failure. There is no durable outbox/retry queue in this implementation.

## BillImageCleanup

This internal collection records Cloudinary asset deletion attempts after replacement, removal, expense deletion, or upload rollback. It stores the Cloudinary `publicId`, cleanup reason, optional expense reference, status, attempt count, and timestamps. Successful cleanup removes the queue record; failed cleanup remains available for retry. It is not exposed as a public API.
