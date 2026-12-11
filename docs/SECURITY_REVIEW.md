# BloodBond: Security and Reliability Review

## Scope

This is a defensive review of the checked-in application with local functional runtime verification. Findings below are verified against the referenced files or the explicitly described local tests; recommendations are separated from observations. This review does not include penetration testing or production configuration inspection.

## Phase 1 changes and remaining limits

- College create, review, membership, profile, and role-change operations use MongoDB transactions and append audit records in the same transaction. The college-admin routes check the verified college and approved membership for that exact college; request bodies cannot choose a target user, role, or organization for the server.
- Public college reads return verified profiles only; membership lists return user display names rather than email/password fields.
- Compose starts a single-node `rs0` replica set and gates backend startup on Mongo health. Runtime verification confirmed `rs.status().myState === 1` (`PRIMARY`), and `backend/server.js` connected to it; `GET /api/colleges` returned HTTP 200. No prior BloodBond container or named Mongo volume was present, so Compose created `bloodbond-platform_mongo_data`; existing unrelated containers and volumes were left untouched.
- No production MongoDB configuration exists in the repository. Production must use a replica set or sharded cluster; a standalone deployment now fails startup.
- College verification is a platform-admin status decision based on profile data. Evidence upload, legal verification procedures, email-domain proof, and multi-factor admin controls are not implemented.

## Findings

### High priority

1. **Fixed/default JWT secrets are accepted.** `docker-compose.yml` sets `JWT_SECRET: docker_jwt_secret_change_me`; `backend/.env.example` uses `change_me`. `backend/server.js` does not reject missing/default secrets before accepting traffic, while `authController.login` signs tokens with the configured value.
   - **Why it matters:** a known signing secret makes token integrity dependent on a value included in the repository/deployment config.
   - **Recommendation:** require an externally supplied high-entropy secret, validate it at startup, and fail closed. Keep secrets out of Compose defaults and logs.

2. **Seed script can delete all users.** `backend/seed.js` calls `User.deleteMany()` before creating demo accounts.
   - **Why it matters:** an operator running the demo seed against the wrong database removes every user document, including production accounts.
   - **Recommendation:** remove destructive behavior, make development seeding idempotent and environment-gated, and require explicit safeguards for any destructive maintenance operation.

3. **Browser stores bearer JWT in local storage.** `src/pages/Login.jsx` writes `token` and `role` to `localStorage`; `src/services/api.js` sends the token in an Authorization header.
   - **Why it matters:** injected script execution can read and exfiltrate the token. The frontend role is also user-controlled, though backend role middleware remains the effective API check.
   - **Recommendation:** assess an HttpOnly, Secure, SameSite cookie/session design and CSRF controls before changing auth; do not rely on local role values for permissions.

4. **Mongo readiness and transaction topology are now checked at startup.** `backend/server.js` awaits the database connection and verifies replica-set/mongos topology before listening.
   - **Verified:** local Compose MongoDB reached `rs0` PRIMARY, the backend connected, and an API request succeeded.
   - **Remaining limitation:** production topology and conversion of a pre-existing populated BloodBond volume remain unverified; no such volume existed on the local host.
   - **Recommendation:** verify the external deployment URI and retain a backup before any production topology change.

### Authorization and privacy

5. **Legacy routes are not organization-scoped.** Phase 1 adds college membership records and enforces approved membership for the requested verified college on the new college/membership routes. Existing donor, request, blood-bank, event, and platform-admin routes remain global.
   - **Why it matters:** reusing these routes for multiple colleges without a new scope check would expose or mutate other organizations' records.
   - **Recommendation:** future campus features must use the existing organization-scoped authorization mechanism; do not infer college ownership from legacy data.

6. **Blood-centre authorization is not verified.** A `bloodbank` global role can edit a profile and add stock; no approval/partnership lifecycle is present. `BloodBank.isActive` is used by public search but is not set by a verification workflow.
   - **Why it matters:** an account role/profile is not evidence that a centre is authorized to verify donations or represent a partner.
   - **Recommendation:** create explicit platform/college review and partnership status; require approved status for drive and verification operations.

7. **Request access is global across blood-bank accounts.** `GET /api/bloodbank/requests` returns all approved requests. Fulfillment checks the selected bank's stock but the request has no assigned bank.
   - **Why it matters:** banks can see and attempt to fulfill requests outside their intended service area/assignment, and users/admins have no stored routing context.
   - **Recommendation:** define a request-to-provider assignment or documented global visibility policy before extending the flow.

8. **Donor profile fields can be mistaken for donation evidence.** `POST /api/user/donate` sets `lastDonationDate` during profile upsert; no route increments `donations` on verified outcomes.
   - **Why it matters:** downstream eligibility, recognition, or certificates based on those fields would make unsupported claims.
   - **Recommendation:** use immutable verification records for new outcomes; preserve legacy counters as unverified history.

9. **Potentially sensitive data has broad read paths.** Admin routes list all users/donors; bank requests are globally visible to bank-role users. Existing fields include email, age, location, and phone.
   - **Why it matters:** broad access increases exposure beyond the minimum operational need.
   - **Recommendation:** define role/organization-specific projections, pagination, retention, and audit access before adding student records.

### Input handling, rate limiting, and error behavior

10. **Validation is ad hoc and incomplete across routes.** Auth and selected fields have manual checks, but validation policy is inconsistent; `eventsRoutes.PUT /:id` passes `req.body` directly to `findByIdAndUpdate`. Several invalid ObjectId/database exceptions become generic 500 responses.
    - **Why it matters:** inconsistent validation causes confusing client behavior, hides invalid input as server faults, and makes new endpoint security harder to reason about.
    - **Recommendation:** define per-endpoint schemas, reject unknown fields, normalize inputs, validate IDs, and map known validation/not-found/conflict errors consistently.

11. **Rate limiting is process-local and trusts forwarded IP input.** `backend/middleware/rateLimit.js` keys a `Map` using the first `X-Forwarded-For` value when present; there is no visible trusted-proxy configuration or shared store. Expired buckets are not proactively removed.
    - **Why it matters:** limits do not aggregate across replicas, forwarded-IP trust can make client identity unreliable, and the map can grow with distinct keys.
    - **Recommendation:** configure trusted proxies explicitly and use a shared Redis-backed limiter only when deployed across instances; retain a bounded cleanup strategy.

12. **Errors are inconsistently surfaced and logged on legacy routes.** Many route catches return only `{ message: "Server error" }` and discard the exception. Phase 1 college controllers return safe status-specific errors and log unexpected failures; `server.js` now exits if MongoDB is unavailable or standalone.
    - **Why it matters:** operators lack diagnostics while clients cannot distinguish validation, conflict, dependency, and internal failures.
    - **Recommendation:** add centralized error handling with safe client messages and structured server-side logs; never return secrets or raw stack traces.

13. **AI endpoint is unauthenticated.** `POST /api/ai/assistant` is protected only by the in-memory rate limiter and sends bounded user/history text to a configured external OpenAI-compatible endpoint.
    - **Why it matters:** an exposed provider key can incur cost; prompts may contain user-submitted sensitive content.
    - **Recommendation:** set provider usage controls, document data handling, keep keys server-side, and apply durable rate/abuse limits before public production use.

### Data integrity and availability

14. **Transaction configuration is runtime-verified locally, not in production.** Blood-bank fulfillment and Phase 1 audited writes use `withTransaction`; Compose starts MongoDB with `--replSet rs0`, initializes the set through a health check, and gates backend start on health.
    - **Why it matters:** MongoDB transactions require a replica set or sharded cluster.
    - **Verified:** Compose health, primary election, backend connectivity, and a forced audit-write failure with membership rollback all passed. No pre-existing BloodBond volume was present to convert.
    - **Remaining limitation:** external production topology remains unverified.
    - **Recommendation:** verify the production URI points to a transaction-capable topology and back up populated data before any topology change.

15. **Legacy query indexes and pagination remain limited.** Phase 1 adds the college, membership, and audit indexes, and its list routes use bounded pagination. Legacy users/donors/requests/events/stock reads can still return whole collections and have few secondary indexes.
    - **Why it matters:** list latency and memory use increase with dataset growth; tenant-scoped filters need appropriate compound indexes.
    - **Recommendation:** add indexes from measured query patterns and implement stable, bounded pagination before campus-scale rollout.

16. **Audit coverage is limited to Phase 1 college and membership actions.** College submission/review/profile changes and membership request/review/role changes now write audit records transactionally. Legacy stock edits, fulfillment, event CRUD, and donor profile changes remain unaudited.
    - **Why it matters:** administrative actions and donation claims cannot be reconstructed reliably.
    - **Recommendation:** add append-only audit records for privileged/new campus actions with actor, organization, target, action, timestamp, and minimal change metadata.

17. **Admin beneficiary data is static and misleading.** `src/pages/admin/AdminBenefit.jsx` contains local examples but no API or database source.
    - **Why it matters:** operational reports may be mistaken for real beneficiary records.
    - **Recommendation:** label/remove the static view in a future source-code phase; do not treat it as data.

## Other verified engineering risks

- The Mongo-backed college/membership integration test is skipped unless `PHASE1_TEST_MONGO_URI` points to a dedicated `_test` replica-set database. It ran here against `bloodbond_phase1_runtime_test`; it verified college and membership creation/review, cross-college denial, audit data, legacy auth/request behavior, and rollback after a forced audit-write failure.
- No automated tests cover donor persistence, blood-bank stock workflows, event CRUD, or blood-bank fulfillment transactions. Local API smoke checks passed for donor create/update, blood-bank profile and stock add/read, and event create/read/update/delete; fulfillment remains unverified.
- `backend/docs/openapi.js` is incomplete relative to live route modules.
- The root frontend Dockerfile runs the Vite development server; it is not a production static-serving configuration.
- Root `package.json` declares `"start": "node server.js"`, but the server is under `backend/server.js`.
- `backend/seed.js` and login UI/README contain public demo credentials.
- React lint reports a missing dependency warning for `loadDashboard` in `src/pages/bloodbank/BloodbankDashboard.jsx`; frontend production build emits a large-chunk warning.
- User registration only creates role `user`; no self-service bank registration, email verification, password reset, or Google OAuth flow was found.
- The repository has no Redis client, BullMQ, worker, Redis environment setting, or Redis service in Compose.
- Fixed Compose and env-example JWT secrets and the destructive demo seed remain unchanged; they were documented in the audit but are outside this Phase 1 change.

## Verified execution checks

- `npm --prefix backend test` with `PHASE1_TEST_MONGO_URI=mongodb://127.0.0.1:27017/bloodbond_phase1_runtime_test?replicaSet=rs0&directConnection=true`: 20 passed, 0 failed, 0 skipped. The transaction rollback check forced an audit-write error, observed HTTP 500, and confirmed the membership remained pending with no approval audit record.
- `npm --prefix backend run db:phase1-indexes` with the local `bloodDonationDB` replica-set URI: passed; only the Phase 1 collections were targeted.
- `npm run lint`: completed with 0 errors and 1 warning in `BloodbankDashboard.jsx`.
- `npm run build`: succeeded; Vite reported a chunk larger than 500 kB.
- `docker compose config --quiet`: passed with a warning that the Compose `version` attribute is obsolete. The MongoDB service reached healthy state, replica set `rs0` was PRIMARY, and the backend API connected successfully.
- Frontend browser checks passed for registration/login, college submission, platform-admin approval, verified-college listing, membership request/approval, college profile update, and existing events/blood-search pages. Temporary UI test records were removed individually; no database was dropped or reset.
- `npm test` at repository root is not configured; the test script is in `backend/package.json`.

