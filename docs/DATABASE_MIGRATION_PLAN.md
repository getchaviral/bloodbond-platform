# BloodBond: Database Migration Plan

## Principles

This is an additive migration plan for the existing MongoDB database. Keep current collections, document IDs, and legacy APIs. Do not infer college membership, event attendance, completed donations, or certificates from unrelated existing values. Use idempotent migration scripts and explicit indexes; back up production data and validate migration counts before rollout. No database changes were made for this audit.

## Existing collections

| Collection/model | Verified fields and relationships | Existing index evidence |
|---|---|---|
| `User` | Name, unique email, password, global role (`admin`, `bloodbank`, `user`); timestamps | Unique `email` |
| `Donor` | Unique `user` ref to `User`; name, age, blood group, city, `donations`, `lastDonationDate` | Unique `user` |
| `BloodBank` | Unique `user` ref to `User`; name, state, district, city, address, phone, `isActive` | Unique `user` |
| `BloodStock` | `bloodBank` ref, group, units, optional `updatedBy` ref to `User` | Unique compound `(bloodBank, bloodGroup)` |
| `BloodRequest` | `user` ref, blood group, units, status | No explicit secondary index |
| `Event` | Title/date/location/city/organizer/description/expected donors/timing | No explicit secondary index |
| `College` | Name/location/contact, review state, submitting user and reviewer | Unique normalized name/state/city; status/createdAt |
| `OrganizationMembership` | College/user refs, scoped role and status, reviewer metadata | Unique college/user; college/status/createdAt; user/status |
| `AuditLog` | Actor/college refs, action/entity, before/after status and role | College/createdAt; actor/createdAt |

All models use Mongo ObjectIds. References are Mongoose references; they are not foreign keys with automatic referential integrity. The current routes do not implement soft deletion or a migration framework.

## Implemented in Phase 1

Phase 1 adds `College`, `OrganizationMembership`, and `AuditLog`; it does not modify existing model schemas or data. The college model records pending/verified/rejected/suspended state. Membership roles are `student`, `college_admin`, and `event_coordinator`; membership states are pending/approved/rejected/suspended. New indexes are declared in the models and can be created idempotently with `npm --prefix backend run db:phase1-indexes`. That script only calls `createIndexes()` on the three new collections and refuses a standalone MongoDB topology.

The Compose development database is configured as a single-node replica set named `rs0`. The backend waits for MongoDB and refuses to start against a standalone server. For a host-run backend, use `mongodb://127.0.0.1:27017/bloodDonationDB?replicaSet=rs0&directConnection=true`; Compose's backend uses `mongodb://mongo:27017/bloodDonationDB?replicaSet=rs0`. A dedicated local integration-test URI is `mongodb://127.0.0.1:27017/bloodbond_phase1_test?replicaSet=rs0&directConnection=true` (database name must end in `_test`).

For Compose, run `docker compose up -d mongo`; the healthcheck initializes `rs0` on first startup and waits for a primary. Verify it with `docker exec bloodbond-mongo mongosh --quiet --eval "printjson({set:rs.conf()._id,state:rs.status().members[0].stateStr})"`. For MongoDB run outside Compose, configure `replication.replSetName: rs0`, restart the existing `mongod` without removing its data directory, and initialize once with `mongosh --host 127.0.0.1:27017 --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"` only if no replica-set configuration exists. Back up populated data before changing topology. Runtime verification on this development host confirmed `rs0` PRIMARY and a successful backend connection. No preexisting BloodBond container or named Mongo volume existed on this host; Compose created `bloodbond-platform_mongo_data`, leaving unrelated volumes untouched. Production must provide a replica set or sharded cluster.

## Remaining proposed additions

| Proposed collection | Minimum purpose and key references |
|---|---|
| `CollegeBloodBankPartnership` | College–blood-bank relationship with pending/approved/suspended state, approver, effective dates. This is distinct from a user's membership in either organization. |
| `DonationDrive` | College, optional reference to an existing `Event`, authorized partner(s), capacity/schedule/status, creator. |
| `DriveRegistration` | Drive and user references, registration/cancellation/check-in state, QR-token hash; unique user/drive registration. |
| `DonationVerification` | Registration, verifying blood-centre/user, outcome, timestamp, and verification reference; enforce one final verification per registration. Store only information needed to establish the outcome. |
| `VolunteerActivity` | Drive, volunteer user, task/assignment, attendance/completion state. |
| `Notification` | Recipient, organization/drive context where applicable, notification type, read state, and delivery state. |
| `Certificate` | User, verified donation/drive, unique certificate identifier, issue/revocation state, and issuance timestamp. |

The `OrganizationMembership` organization discriminator must be validated server-side; never trust a client-supplied organization ID without checking membership. Use compound indexes for high-volume queries after confirming query patterns, including membership lookup by user/org/status, drive list by college/date/status, registrations by drive/user/state, notifications by recipient/read/date, and audit records by organization/date.

## Existing model handling

- **`User`:** keep existing IDs, credentials, timestamps, and global role values. New campus roles belong in membership records, not in `User.role`; this preserves the existing login role routing and admin/blood-bank access.
- **`Donor`:** retain current documents and aggregate values. Do not backfill `DonationVerification` from `donations` or `lastDonationDate`, because the current endpoint can set the date while saving a profile and does not create donation evidence. New verified counts should derive from verification records.
- **`BloodBank`:** preserve all records and stock relationships. Add only an explicit authorization status and review metadata if needed; do not interpret current `isActive` or a `bloodbank` global role as proof of a partnership. The college partnership is a separate relationship.
- **`BloodRequest`:** preserve records and status values. It remains separate from drive registration; do not import requests into drives.
- **`Event`:** preserve existing records and public behavior. New `DonationDrive` documents can reference an existing `Event`; event entries without a drive remain valid legacy events. Do not turn `donorsExpected` into registrations or attendance.

## Migration and rollout sequence

1. **Preflight:** take a verified backup, record per-collection counts, review email uniqueness and existing model indexes, and verify production MongoDB topology. The checked-in Compose database runs as single-node `rs0`; existing fulfillment and transactional audit writes require a replica set.
2. **Phase 1 indexes:** deploy the three new models and run `npm --prefix backend run db:phase1-indexes`. The command does not drop indexes or touch legacy collections. Back up the existing database before changing an existing development MongoDB volume to replica-set mode.
3. **College onboarding:** college records and memberships are now created through authenticated APIs and admin review. Verification is manual; no domain-based inference is performed.
4. **Drive linkage:** create new drives with optional `Event` references. If creating an event and drive together, use a MongoDB transaction and test rollback. Leave historical events untouched unless a human explicitly associates them.
5. **Registration/verification:** write registration and verification records as new lifecycle data. Make QR check-in and verification idempotent and authorized; never mutate legacy donor counters as a substitute for event records.
6. **Compatibility:** retain legacy user, donor, bank, request, stock, and event routes while new client screens roll out. Keep old documents readable even if new optional status fields are absent.

## Preservation, rollback, and data safety

The safe migration path requires no destructive backfill. Legacy IDs and records remain valid; new data is additive. If a phase must be rolled back, disable its new routes/UI and leave its documents intact for inspection or later re-enable. Do not drop new collections or attempt to reverse a migration by rewriting or deleting legacy records. Export and verify backups before any later migration that changes existing document fields.

For a local backup before switching a populated standalone MongoDB volume to replica-set mode, use `mongodump --uri "mongodb://127.0.0.1:27017/bloodDonationDB" --out ./backup-before-rs0` while the old server is running. Restore only into an explicitly selected target using `mongorestore`; never use a destructive restore option against the source volume. Roll back application code without rolling back or deleting college/membership/audit collections. If the replica-set conversion fails, keep the backup, do not remove the named Mongo volume, and restore into a separately named test instance for diagnosis. The local verification used a newly created Compose volume because no existing BloodBond Mongo volume was present; no existing database was reset.

