# BloodBond: Current Architecture

## Scope and evidence

This report describes implementation found in the repository, not features described only in the README or UI. Principal evidence is `src/App.jsx`, `src/services/`, `src/pages/`, `backend/app.js`, `backend/routes/`, `backend/controllers/`, `backend/middleware/`, `backend/models/`, `backend/tests/`, the package manifests, Dockerfiles, and `docker-compose.yml`.

## Frontend

The client is a React 19 single-page application built with Vite and Tailwind CSS. `src/main.jsx` mounts `App` inside `StrictMode`; `src/App.jsx` owns the React Router route table. There is no shared application state store or API data/cache layer. Pages generally call the Axios client in `src/services/api.js` directly.

### Routes and screens

| Route | Screen | Implementation |
|---|---|---|
| `/` | `src/pages/Home.jsx` | Static marketing content and animated hard-coded counters. |
| `/findblood` | `src/pages/FindBlood.jsx` | Calls public stock search and renders stock results. |
| `/community` | `src/pages/Community.jsx` | Static testimonial array; no community API. |
| `/rewards` | `src/pages/Rewards.jsx` | Static tier descriptions; no user-specific reward data. |
| `/login` | `src/pages/Login.jsx` | Calls login API and stores returned token/role in local storage. |
| `/register` | `src/pages/Register.jsx` | Calls account registration API. |
| `/events` | `src/pages/PublicEvents.jsx` | Calls public events list. |
| `/events/:id` | `src/pages/PublicEventDetails.jsx` | Calls event detail API; “I Want to Participate” has no handler. |
| `/colleges` | `src/pages/colleges/CollegeDirectory.jsx` | Lists verified colleges, submits college applications, requests student membership. |
| `/college` | `src/pages/college/CollegeDashboard.jsx` | Lists the current user's college memberships. |
| `/college/:collegeId` | `src/pages/college/CollegeDashboard.jsx` | College-admin profile editing and membership administration; server still authorizes each operation. |
| `/admin` | `src/pages/admin/AdminDashboard.jsx` | Calls global admin stats API. |
| `/admin/colleges` | `src/pages/admin/ManageColleges.jsx` | Platform-admin college verification/rejection/suspension UI. |
| `/admin/donors` | `src/pages/admin/ManageDonors.jsx` | Calls global donor list API. |
| `/admin/users` | `src/pages/admin/AdminUsers.jsx` | Calls global user list API. |
| `/admin/events` | `src/pages/admin/ManageEvents.jsx` | Calls events API for listing, creation, and deletion. |
| `/admin/events/:id` | `src/pages/admin/EventDetails.jsx` | Reads event detail; this screen does not edit it. |
| `/admin/requests` | `src/pages/admin/ManageRequests.jsx` | Calls admin request list and approve/reject APIs. |
| `/admin/reports` | `src/pages/admin/Reports.jsx` | Calls global stats API and generates a client-side PDF. |
| `/admin/benefit` | `src/pages/admin/AdminBenefit.jsx` | Displays a hard-coded beneficiary list. |
| `/bloodbank` | `src/pages/bloodbank/BloodbankDashboard.jsx` | Calls profile, stock, and approved-request APIs; supports profile/stock updates and fulfillment. |
| `/user` | `src/pages/user/UserDashboard.jsx` | Links to request and donor registration screens. |
| `/user/request` | `src/pages/user/RequestBlood.jsx` | Submits a blood request. |
| `/user/donate` | `src/pages/user/DonateBlood.jsx` | Creates or updates a donor profile. |

`Navbar`, `AdminNavbar`, `Footer`, `ProtectedRoute`, and `AskAI` are shared components. `src/services/auth.js` wraps registration/login and logout; `src/services/ai.js` wraps the assistant endpoint. The AI widget is mounted on every route.

## Backend

The backend is a CommonJS Express 5 application using Mongoose. `backend/server.js` loads dotenv, creates the app, starts a MongoDB connection, and calls `listen`. `backend/app.js` configures JSON parsing, CORS, route mounts, and Swagger UI. Route modules contain both HTTP handling and direct Mongoose operations; there is one `backend/controllers/authController.js`, but no general service or repository layer.

| Mount | Source | Live endpoints |
|---|---|---|
| `/api/auth` | `backend/routes/authRoutes.js` | `POST /register`, `POST /login` |
| `/api/admin` | `backend/routes/adminRoutes.js` | `GET /users`, `/stats`, `/donors`, `/requests`; `POST /approve/:id`, `/reject/:id` |
| `/api/bloodbank` | `backend/routes/bloodbankRoutes.js` | `GET /profile`, `/stock`, `/requests`; `PUT /profile`; `POST /stock`, `/fulfill/:id` |
| `/api/user` | `backend/routes/userRoutes.js` | `POST /request`, `/donate`; `GET /requests` |
| `/api/events` | `backend/routes/eventsRoutes.js` | `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` |
| `/api/colleges` | `backend/routes/collegeRoutes.js` | `GET /`, `/mine`, `/admin`, `/:collegeId`; `POST /`, `/:collegeId/verification`, `/:collegeId/memberships`; `PATCH /:collegeId`, `/:collegeId/memberships/:membershipId`; `GET /:collegeId/memberships` |
| `/api/public` | `backend/routes/publicRoutes.js` | `GET /blood-stock` |
| `/api/ai` | `backend/routes/aiRoutes.js` | `POST /assistant` |
| `/api-docs` | `backend/docs/openapi.js` | Swagger UI; the OpenAPI paths do not enumerate the full live API. |

`backend/routes/aiRoutes.js` calls an OpenAI-compatible provider when configured and otherwise returns a local rule-based response. It is not authenticated.

## MongoDB collections and relationships

The Mongoose models are `User`, `Donor`, `BloodBank`, `BloodStock`, `BloodRequest`, `Event`, `College`, `OrganizationMembership`, and `AuditLog`.

- `Donor.user` references `User` and is unique: one donor profile per user.
- `BloodBank.user` references `User` and is unique: one blood-bank profile per user.
- `BloodStock.bloodBank` references `BloodBank`; the `(bloodBank, bloodGroup)` pair has a unique index.
- `BloodRequest.user` references `User`. Requests have blood group, units, and a four-state lifecycle; no destination blood bank is stored.
- `Event` is standalone. It has no college, organizer user, registration, or blood-bank relationship.
- `College.submittedBy` references `User`; colleges have pending/verified/rejected/suspended states and verifier metadata.
- `OrganizationMembership` references one `College` and one `User`, with student/college-admin/event-coordinator roles and pending/approved/rejected/suspended states. A unique college/user index permits many organizations per user while preventing duplicate memberships in one college.
- `AuditLog` references the acting user and college and stores append-only college/membership action records. No audit API exposes these records.
- `User.email` is unique. The new college and membership query/uniqueness indexes are declared in their models; existing models otherwise retain their prior indexes.

Mongoose `ref` fields are references, not relational foreign-key enforcement. Routes usually query the models directly; most list responses do not populate their related user/bank.

## Authentication and authorization

`backend/controllers/authController.js` normalizes email, validates required fields/email/password length, creates a `User`, and signs a one-day JWT containing `{ id, role }`. `backend/models/User.js` hashes modified passwords with bcrypt in a `pre("save")` hook; login checks with `bcrypt.compare`.

`backend/middleware/authMiddleware.js` verifies bearer JWTs and optionally compares the token role against one required role. Existing global roles remain `admin`, `bloodbank`, and `user`; college roles are separate membership records and do not alter login roles. `backend/middleware/organizationAuthorization.js` requires an approved `college_admin` membership in the requested verified college before membership-list or membership-management operations. College IDs and roles in request bodies do not grant authorization. Registration forces global role `user`; there is no Google OAuth route/provider.

The frontend `ProtectedRoute` uses local-storage token/role values only to gate navigation. Backend middleware performs the relevant API checks. No organization/membership authorization exists.

## Rate limiting, Redis, and caching

`backend/middleware/rateLimit.js` stores counters in a process-local `Map`. It is used by auth routes and the AI endpoint. It is neither shared across instances nor Redis-backed; expired entries are not proactively removed. No Redis client, Redis configuration, BullMQ dependency, cache implementation, or worker is present in the checked-in manifests/source/Compose setup.

## Existing workflows

- **Account:** `POST /api/auth/register` creates a basic user; `POST /api/auth/login` issues a JWT.
- **Donor:** `POST /api/user/donate` upserts a donor profile by user ID. It sets `lastDonationDate` at profile save time, not after a verified donation. No handler increments `donations`.
- **Blood request:** user submits group/units; admin reads pending requests and approves/rejects; a blood-bank user reads all approved requests. `POST /api/bloodbank/fulfill/:id` checks request status and bank stock and attempts to deduct stock and mark the request fulfilled in one Mongoose transaction. The request is not assigned to a specific bank.
- **Blood bank:** a role-eligible user can create/update a profile and increment stock. The `isActive` property is used by the public search aggregation; no authorization/verification workflow is present.
- **Events:** admin CRUD and public list/detail are implemented. There is no event registration API or persisted attendee list. The public participation button is inert.
- **Colleges/memberships:** authenticated users submit college records; platform admins approve/reject/suspend them. Approval activates the submitter's initial college-admin membership. Users request student memberships; college admins can approve/reject/suspend/restore them and grant/revoke event-coordinator role. Rejected applicants can resubmit college details. Public college reads expose verified profile fields only.
- **Rewards/reporting:** reward tiers and beneficiary entries are static. Reports reuse global stats and generate a browser PDF; they are not campus analytics.

## Tests and deployment configuration

Backend tests use Node's built-in test runner. Existing tests remain, with new validator and organization-authorization tests plus `backend/tests/colleges.integration.test.js`. The integration suite requires `PHASE1_TEST_MONGO_URI` pointing to a dedicated database ending in `_test`; without it, that suite is skipped. No coverage configuration exists. Root `package.json` has no `test` script; run `npm --prefix backend test`.

The repository includes:

- Root frontend Dockerfile: installs dependencies and runs `vite --host 0.0.0.0 --port 5173` (development server).
- `backend/Dockerfile`: installs dependencies and runs `node server.js`.
- `docker-compose.yml`: frontend, backend, and MongoDB 7. MongoDB now starts as a single-node replica set (`rs0`), health-checks/initiates that set, and gates backend startup on health. The backend URI selects `rs0`. The existing data volume is retained. The Compose database still has no authentication; `depends_on` for the frontend is startup ordering only.
- Root `.env.example`: `VITE_API_URL`.
- `backend/.env.example`: `MONGO_URI` for a local single-node replica set with `directConnection=true`, `JWT_SECRET`, `PORT`, `CORS_ORIGINS`, optional `PHASE1_TEST_MONGO_URI`, and AI provider settings. No Redis or OAuth variables are present.
- `backend/docs/openapi.js`: partial API documentation.

## Important verified caveats

- Compose supplies the fixed `JWT_SECRET` value `docker_jwt_secret_change_me`; the backend env example uses `change_me`.
- `backend/server.js` now waits for MongoDB and refuses to listen unless `hello` reports a replica set or mongos. Runtime verification confirmed the Compose `rs0` primary, application connection, and successful API response. No prior BloodBond container or named Mongo volume was present; Compose created `bloodbond-platform_mongo_data` without changing unrelated volumes.
- An external production MongoDB deployment is not represented in this repository. It must be a replica set or sharded cluster and its `MONGO_URI` must connect to that topology; standalone production MongoDB now fails startup intentionally.
- Root `package.json` has a `start` script invoking `node server.js`, but the inspected root has no `server.js`; the backend server is `backend/server.js`.
- `backend/seed.js` calls `User.deleteMany()` before creating demo accounts.

