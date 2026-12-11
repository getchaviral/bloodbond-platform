# BloodBond: Incremental Implementation Roadmap

## Shared design constraints

- Continue with the existing React/Vite client, Express backend, MongoDB database, and global JWT roles.
- Implement campus permissions through active organization memberships checked server-side.
- Put business rules and state transitions in backend services; keep route/controller layers focused on HTTP and validation.
- Preserve existing APIs and data. Add new campus endpoints rather than changing old request, donor, blood-bank, or event contracts.
- Write focused integration tests for success, validation, authorization, duplicate/idempotency, and failure paths.
- No application source or database changes were made as part of this audit.

## Phase 1 — College and membership architecture (implemented)

**Outcome:** verified colleges, membership request/approval, and scoped roles work without changing legacy login roles.

- **Created:** `backend/models/College.js`, `OrganizationMembership.js`, `AuditLog.js`; `backend/services/collegeService.js`; `backend/controllers/collegeController.js`; `backend/routes/collegeRoutes.js`; `backend/middleware/organizationAuthorization.js`; `backend/validators/collegeValidators.js`; `backend/utils/HttpError.js`; `backend/scripts/phase1Indexes.js`; `backend/tests/collegeValidators.test.js`, `organizationAuthorization.test.js`, `collegeRoutes.auth.test.js`, `colleges.integration.test.js`; `src/pages/colleges/CollegeDirectory.jsx`; `src/pages/college/CollegeDashboard.jsx`; `src/pages/admin/ManageColleges.jsx`.
- **Modified:** `backend/app.js`, `backend/server.js`, `backend/package.json`, `backend/.env.example`, `docker-compose.yml`, `README.md`, `src/App.jsx`, `src/components/AdminNavbar.jsx`, and `src/components/Navbar.jsx`.
- **Database:** new College, OrganizationMembership, and AuditLog collections/indexes. Existing collections and role values are unchanged. Index setup is available with `npm --prefix backend run db:phase1-indexes`.
- **API:** verified public college list/detail; authenticated college submission; platform-admin verification/rejection/suspension; profile update by submitter while pending/rejected or approved college admin while verified; membership request, scoped list/review, student/coordinator role changes, and current user's membership list.
- **Frontend:** college directory/submission/join UI; user's membership list and college-admin profile/membership management; platform-admin college review screen.
- **Tests:** the Mongo-backed lifecycle suite covers college submission/approval/rejection, membership request/approval/rejection and role changes, cross-college denial, audit data, rollback on a forced audit-write error, and existing auth/request workflows. All 20 backend tests passed against a dedicated `_test` database on the replica set; without `PHASE1_TEST_MONGO_URI`, only the integration test is skipped. Local regression smoke checks also passed for donor profile, blood-bank profile/stock, and event CRUD APIs.
- **MongoDB:** Compose initializes a single-node `rs0` replica set and waits for it before backend startup. `server.js` refuses standalone MongoDB. Runtime checks confirmed the service healthy and `rs0` PRIMARY, the application connected and served its API, and the Phase 1 index script succeeded. No preexisting BloodBond Mongo volume was present, so Compose created `bloodbond-platform_mongo_data`; no existing volume or database was deleted. Production must supply a replica set/mongos URI.

## Phase 2 — Donation drive management

**Outcome:** college admins/coordinators can manage drives, with authorized blood-centre partnerships.

- **Create:** `backend/models/DonationDrive.js`, `CollegeBloodBankPartnership.js`; drive service/controller/routes and validators; college drive-management page(s); focused drive integration tests.
- **Modify:** `backend/app.js`, `src/App.jsx`, `src/components/AdminNavbar.jsx` or college navigation; `src/pages/PublicEvents.jsx`, `PublicEventDetails.jsx`, and `admin/ManageEvents.jsx` only where needed to expose links/labels while retaining the legacy event flow.
- **Database:** add drive and college–blood-bank partnership collections/indexes. A drive may reference an `Event`; existing events stay unmodified and valid.
- **API:** scoped drive CRUD/list/detail and partner approval/suspension. Validate capacity, schedule, status transitions, and active college membership in services.
- **Frontend:** college-scoped drive list/create/edit/detail; partner selection/status; public drive details linked from existing event discovery.
- **Tests:** cross-college denial, inactive/unapproved partner denial, date/capacity validation, duplicate or invalid linkage, legacy event list/detail still functioning.
- **Dependencies:** Phase 1 membership authorization. No event registration is implied by a drive.

## Phase 3 — Student registration and QR check-in

**Outcome:** a student can register for a drive and an authorized coordinator can check them in once.

- **Create:** `backend/models/DriveRegistration.js`; registration/check-in service/controller/routes and validators; student registration and registration-detail UI; coordinator roster/check-in UI; integration tests.
- **Modify:** `backend/app.js`, `src/App.jsx`, and `src/pages/PublicEventDetails.jsx` or drive details to link registration; add membership checks for coordinator actions.
- **Database:** registration collection with unique user/drive constraint and indexes. Store a hash for a high-entropy, scoped QR token; do not store bearer token plaintext.
- **API:** register/cancel; retrieve own registration; scoped roster; one-time/idempotent check-in. Avoid returning student information to users outside the relevant college/drive.
- **Frontend:** authenticated student registration/status; coordinator roster and QR scan/entry flow. Provide a manual authorized check-in fallback for unavailable camera access.
- **Tests:** unauthenticated registration, duplicate registration, capacity boundary/race, invalid/expired/replayed token, wrong-drive token, unauthorized coordinator, idempotent repeated check-in.
- **Dependencies:** Phase 2 drives and Phase 1 organization authorization. QR library choice is a later implementation decision; no package is installed in this audit.

## Phase 4 — Donation verification and volunteer management

**Outcome:** authorized centre staff record donation outcomes separately from attendance; colleges manage volunteers.

- **Create:** `backend/models/DonationVerification.js`, `VolunteerActivity.js`; verification and volunteer services/controllers/routes, validators, dashboards, and integration tests.
- **Modify:** `backend/app.js`, `src/App.jsx`, and relevant college/drive screens; extend `BloodBank` with explicit review status only after deciding the review workflow.
- **Database:** verification and volunteer activity collections/indexes. Do not treat check-in as donation proof. Keep verification records auditable and avoid collecting unnecessary health details.
- **API:** centre-authorized verification tied to a registration; college-scoped volunteer assignment, attendance, and completion actions.
- **Frontend:** authorized verifier workflow and volunteer roster/assignment/attendance views.
- **Tests:** only approved partner/authorized staff can verify; verification cannot be duplicated or changed without an audited correction path; registration must exist and be checked in as required by policy; cross-organization denial; volunteer assignment/attendance state transitions.
- **Dependencies:** Phase 3 registration/check-in and Phase 2 partnership. Legacy donor count/date remains unchanged until a separately defined, evidence-backed compatibility rule exists.

## Phase 5 — Notifications and background jobs

**Outcome:** persisted in-app notifications and retryable asynchronous delivery where a real delivery channel is selected.

- **Create:** `backend/models/Notification.js`; notification service/controller/routes; `backend/queues/notificationQueue.js`; `backend/workers/notificationWorker.js`; worker tests.
- **Modify:** `backend/app.js`, backend start scripts, `docker-compose.yml` only if Redis is not externally provided, and event/registration/verification services to emit notification intents.
- **Database:** recipient-scoped Notification records with read/delivery state and indexes.
- **API:** list/read notifications; internal enqueue paths from membership, registration, drive changes, verification, and certificate events as appropriate.
- **Frontend:** notification list/read state and links to the related drive/membership.
- **Tests:** notification persistence and scoping; transient worker failure/retry; duplicate job idempotency; invalid recipient; Redis unavailable behavior; ensure a persisted in-app notification is not lost when delivery fails.
- **Dependencies:** preceding event and membership workflows. The source has no Redis client, BullMQ, Redis URL, or worker. Verify the claimed external Redis endpoint first. Add BullMQ and any delivery provider only when channel requirements are set; otherwise deliver in-app notifications without external messaging.

## Phase 6 — Analytics, security, and production readiness

**Outcome:** campus analytics are based on verified records; operational risks in the existing application are addressed in controlled, separately testable changes.

- **Create:** analytics service/validators/tests; controlled idempotent index/migration scripts; health/readiness endpoints and operational documentation as needed.
- **Modify:** scoped dashboard/report pages; admin request/bank/event services for explicit scoping/audit where chosen; `backend/server.js` to validate configuration and coordinate readiness; `backend/middleware/rateLimit.js` to use a shared store if deployed across instances; Docker/Compose and environment examples for production-safe configuration.
- **Database:** query indexes derived from explain plans; no destructive migration. Add audit coverage to legacy privileged mutations only after documenting retention and access policy.
- **API:** college-scoped aggregate endpoints with explicit definitions for registered, checked-in, verified, and volunteer metrics; readiness and health endpoints.
- **Frontend:** college admin analytics and reports; no redesign implied.
- **Tests:** aggregation correctness and tenant boundaries; authorization regression suite; Mongo transaction tests on replica-set topology; startup failure on missing/weak secrets; readiness behavior; rate limit consistency across instances; backup/restore and migration dry-run.
- **Dependencies:** previous data workflows. Security changes should be individually deployable; do not combine token/session redesign, rate limiter replacement, and API contract changes in a single release.

## Release and rollback guidance

Ship additive phases with backward-compatible routes and optional references. Use feature flags only if operational rollout requires them; do not add configuration knobs without a specific failure/rollout need. Rollback by disabling new screens/routes or redeploying the prior application version; retain newly created records. Before transaction-dependent features, verify that production and test MongoDB topology supports transactions. Do not claim campus analytics or certificates from unverified legacy counters.

