# BloodBond: Feature Audit

## Status definitions

Statuses describe the end-to-end implementation verified in this repository, not marketing copy:

- **Fully implemented:** meaningful frontend flow, backend behavior, and persisted data exist for the described scope.
- **Partially implemented:** some layers/workflow states exist, but key behavior or end-to-end steps are missing.
- **UI only:** a visible screen/control exists without a corresponding persisted backend workflow.
- **Backend only:** API/data behavior exists without a corresponding user-facing flow.
- **Not implemented:** no meaningful end-to-end implementation was found.
- **Broken:** the apparent workflow conflicts with the configured runtime or cannot work as configured.

## Current functionality inventory

| Feature | Frontend | Backend | Database | Status |
|---|---|---|---|---|
| Public home/marketing | `src/pages/Home.jsx`; counters animate locally | None for page counters | None | UI only |
| Community stories | `src/pages/Community.jsx`; local `stories` array | None | None | UI only |
| Rewards tiers | `src/pages/Rewards.jsx`; static Bronze/Silver/Gold | No reward service/API | Donor has `donations`, but no verified event updates it | UI only |
| Register/login | `Register.jsx`, `Login.jsx`; saves JWT and role in local storage | `authController.register/login`; bearer JWT middleware | `User`; bcrypt save hook | Fully implemented for basic password accounts |
| Google OAuth | No OAuth screen/flow | No provider route or callback | No OAuth fields/model | Not implemented |
| Admin dashboard/stats | `admin/AdminDashboard.jsx` calls `/admin/stats` | `adminRoutes.js` counts users, donors, requests, and stock | Counts existing collections | Partially implemented; global counts only |
| User listing | `admin/AdminUsers.jsx` | `GET /api/admin/users`, excludes password | `User` | Fully implemented for unpaginated global read |
| Donor registration/list | `user/DonateBlood.jsx`, `admin/ManageDonors.jsx` | donor upsert and admin list | `Donor` unique by user | Partially implemented; profile registration exists, verified donation lifecycle does not |
| Blood request creation/history | `user/RequestBlood.jsx`; no history UI in dashboard | `POST /user/request`, `GET /user/requests` | `BloodRequest` | Partially implemented; basic request only, no hospital/location/assignment/notification |
| Request approval/rejection | `admin/ManageRequests.jsx` | Admin endpoints check pending state | `BloodRequest.status` | Fully implemented for the basic state changes |
| Blood-bank profile | `bloodbank/BloodbankDashboard.jsx` | Profile GET/PUT, upsert by authenticated bank user | `BloodBank` | Fully implemented for profile details; not verification |
| Stock management/search | Bank dashboard, `FindBlood.jsx` | Stock increment, own/global reads, public aggregation | `BloodStock`, unique bank/group | Fully implemented for basic stock; bank identity authorization and transaction environment require attention |
| Fulfill blood request | Bank dashboard button | Transaction checks approved state and sufficient stock | Request status and stock updated together | Broken in provided Compose topology: Mongo is not configured as a replica set, which transactions require |
| Admin events | `admin/ManageEvents.jsx`, `EventDetails.jsx` | Admin event CRUD | `Event` | Partially implemented; no drive lifecycle or attendee registration |
| Public events | `PublicEvents.jsx`, `PublicEventDetails.jsx` | Public list/detail endpoints | `Event` | Partially implemented; participate button has no handler/API |
| Admin reports/PDF | `admin/Reports.jsx` | Reuses `/admin/stats` | Aggregates current collections | Partially implemented; PDF works from global summary, not operational/campus analytics |
| Beneficiaries | `admin/AdminBenefit.jsx` | None | Hard-coded page array | UI only |
| College registration and verification | `pages/colleges/CollegeDirectory.jsx`, `pages/admin/ManageColleges.jsx` | `POST /api/colleges`, `GET /api/colleges/admin`, `POST /:collegeId/verification` | `College`, `OrganizationMembership`, `AuditLog` | Fully implemented for manual platform-admin review; no evidence-upload or automated institution verification |
| Organization memberships | `pages/colleges/CollegeDirectory.jsx`, `pages/college/CollegeDashboard.jsx` | `GET /mine`, college-scoped list and status/role actions | `OrganizationMembership` | Fully implemented for student requests, admin approval, suspension/restore, and coordinator role assignment |
| AI assistant | `AskAI.jsx`, `services/ai.js` | Public rate-limited endpoint; provider or local rules | None | Partially implemented; does not execute product actions or access live stock |
| Rate limiting | Not visible | Process-local middleware on auth and AI | In-memory `Map` | Partially implemented; not distributed/Redis-backed |
| Redis caching/queues | None | No Redis/BullMQ client or worker | None | Not implemented |

## Campus-first product mapping

| Product capability | What exists now | Reusable | Needs modification | New development |
|---|---|---|---|---|
| Student accounts | Basic `user` registration and login | `User`, bcrypt, JWT, auth API/client | Add college context without changing global role or breaking existing login | Student onboarding and profile/college membership UI |
| College registration and verification | Authenticated user submissions and manual platform-admin review now exist | Existing JWT identity and global admin role | Add evidence/document review and verification standards before launch | Automated domain/document verification remains out of scope |
| Organization memberships | Users request student membership; platform/college admins make role/status decisions | Existing JWT identity; new `College` and `OrganizationMembership` | Extend scopes as future organization types are introduced | Blood-bank staff memberships/partnerships remain future work |
| College admin dashboards | Basic profile and membership management screen | Existing auth/client/API patterns | Add drive management and campus-specific analytics later | Full dashboard modules are future phases |
| Event coordinators | College admin can assign/revoke coordinator membership role | Membership records and scoped college authorization | Add coordinator permissions when drive workflows exist | Coordinator drive tasks and views remain future work |
| Donation drives | Event CRUD/public event listing | `Event` fields, list/detail pages, admin event experience | Extend event operations while retaining legacy events | Drive lifecycle, capacity, partner assignment, status |
| Blood-centre partnerships | Blood-bank profiles and stock | `BloodBank`, bank-role API, stock | Add explicit authorization and college relationship | Partnership approval records and management |
| Student registration | Generic account and inert event “participate” control | Existing event list/detail and user identity | Connect events/drives to registrations | Registration records, capacity and cancellation flow |
| QR check-in | None | Existing authenticated user and event IDs | Add staff/coordinator authorization | Secure QR token lifecycle and idempotent check-in API/UI |
| Donation verification | Donor profile count/date fields only; date is set on profile save | `Donor` profile and bank identity | Stop interpreting profile fields as proof | Verifier identity, immutable verification records and rules |
| Volunteer management | None | Drive/event concepts once introduced | — | Volunteer roles, activity assignments and attendance |
| Certificates/recognition | Static tiers; browser PDF report | Existing `Donor`, `jsPDF` report patterns | Base awards on verified outcomes, not profile counters | Certificate issue/revoke records and verification view |
| Notifications | None | Existing AI service pattern is not a notification system | — | Persisted notifications, read state, delivery lifecycle |
| College analytics | Global admin aggregate stats only | Existing aggregation/report patterns | Add organization scope and verified-source definitions | Drive/college analytics and scoped reports |

## Frontend-to-backend trace notes

- `DonateBlood.jsx` calls `POST /api/user/donate`; that endpoint upserts `Donor` and sets `lastDonationDate` immediately. It does not record an appointment, attendance, or verified donation.
- `RequestBlood.jsx` calls `POST /api/user/request`; the route persists only user, blood group, units, and status. The screen's “notify nearby blood banks” copy is not backed by a notification API.
- `ManageRequests.jsx` calls approve/reject routes. `BloodbankDashboard.jsx` reads every approved request and can attempt fulfillment; no bank assignment is stored.
- `ManageEvents.jsx` posts/gets/deletes `/api/events`; `PublicEvents.jsx` reads the same collection. The participation control in `PublicEventDetails.jsx` has no event handler.
- `FindBlood.jsx` calls `/api/public/blood-stock`; the backend aggregates stock with active bank profiles. The separate `src/data/mockBloodBanks.js` is not used by that page.
- `Reports.jsx` derives its PDF from `/api/admin/stats`; `AdminBenefit.jsx` does not use this API and renders static data.
- The AI local-answer rules mention event registration and nearby alerts, but those workflows are absent from the source.
- College submissions force the submitter identity from the verified JWT. Approval activates that submitter's initial `college_admin` membership; membership request bodies cannot assign their own role or target user.
- Membership lists and decisions require a verified college plus an approved `college_admin` membership for the exact route college ID. Public college endpoints return verified colleges only.
- College verification currently means an authenticated platform admin changing status; the product has no document upload, institution-domain proof, or automated verification source.
- The new Mongo-backed college integration test is conditional on a dedicated replica-set database; it was skipped in this environment because Docker/MongoDB was unavailable.

