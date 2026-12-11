const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
require("dotenv").config();
const User = require("../models/User");
const College = require("../models/College");
const OrganizationMembership = require("../models/OrganizationMembership");
const AuditLog = require("../models/AuditLog");
const BloodRequest = require("../models/BloodRequest");

process.env.JWT_SECRET = process.env.JWT_SECRET || "phase1_integration_test_secret";
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS || "http://localhost:5173";

const mongoUri = process.env.PHASE1_TEST_MONGO_URI;

test(
  "college and membership API lifecycle preserves existing auth and request workflows",
  { skip: mongoUri ? false : "Set PHASE1_TEST_MONGO_URI to a dedicated replica-set database ending in _test" },
  async () => {
    const databaseName = decodeURIComponent(new URL(mongoUri).pathname.slice(1));
    if (!databaseName.endsWith("_test")) {
      throw new Error("PHASE1_TEST_MONGO_URI database name must end in _test");
    }

    const createdUserIds = [];
    const createdCollegeIds = [];
    const emails = [];
    let server;

    try {
      await mongoose.connect(mongoUri);
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== "isdbgrid") {
        throw new Error("Integration tests require a replica set or sharded cluster");
      }

      const createApp = require("../app");
      server = await new Promise((resolve, reject) => {
        const instance = createApp().listen(0, () => resolve(instance));
        instance.once("error", reject);
      });
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      function tokenFor(user) {
        return jwt.sign(
          { id: String(user._id), role: user.role },
          process.env.JWT_SECRET
        );
      }

      async function request(path, { method = "GET", token, body } = {}) {
        const response = await fetch(`${baseUrl}${path}`, {
          method,
          headers: {
            ...(body ? { "Content-Type": "application/json" } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const payload = await response.json();
        return { status: response.status, payload };
      }

      const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const admin = await User.create({
        name: "Phase 1 Admin",
        email: `phase1-admin-${unique}@example.test`,
        password: "password123",
        role: "admin",
      });
      const submitter = await User.create({
        name: "College Applicant",
        email: `phase1-owner-${unique}@example.test`,
        password: "password123",
      });
      const secondOwner = await User.create({
        name: "Second Applicant",
        email: `phase1-second-${unique}@example.test`,
        password: "password123",
      });
      const student = await User.create({
        name: "Student Member",
        email: `phase1-student-${unique}@example.test`,
        password: "password123",
      });
      createdUserIds.push(admin._id, submitter._id, secondOwner._id, student._id);
      emails.push(
        `phase1-auth-${unique}@example.test`,
        `phase1-owner-${unique}@example.test`,
        `phase1-second-${unique}@example.test`,
        `phase1-student-${unique}@example.test`
      );

      const adminToken = tokenFor(admin);
      const submitterToken = tokenFor(submitter);
      const secondOwnerToken = tokenFor(secondOwner);
      const studentToken = tokenFor(student);

      assert.equal((await request("/api/colleges", { method: "POST", body: {} })).status, 401);

      const collegeResponse = await request("/api/colleges", {
        method: "POST",
        token: submitterToken,
        body: {
          name: `Phase 1 College ${unique}`,
          state: "Test State",
          city: "Test City",
          website: "https://example.edu",
        },
      });
      assert.equal(collegeResponse.status, 201);
      const collegeId = collegeResponse.payload.college._id;
      createdCollegeIds.push(collegeId);
      assert.equal(collegeResponse.payload.college.status, "pending");
      assert.equal(collegeResponse.payload.membership.role, "college_admin");
      assert.equal(collegeResponse.payload.membership.status, "pending");
      assert.equal(
        (
          await request(`/api/colleges/${collegeId}/memberships`, {
            token: submitterToken,
          })
        ).status,
        403
      );
      assert.equal(
        (await request(`/api/colleges/${collegeId}`, {})).status,
        404
      );
      assert.equal(
        (
          await request(`/api/colleges/${collegeId}/verification`, {
            method: "POST",
            token: submitterToken,
            body: { action: "approve" },
          })
        ).status,
        403
      );

      const approved = await request(`/api/colleges/${collegeId}/verification`, {
        method: "POST",
        token: adminToken,
        body: { action: "approve" },
      });
      assert.equal(approved.status, 200);
      assert.equal(approved.payload.college.status, "verified");
      assert.equal(
        (await OrganizationMembership.findOne({ college: collegeId, user: submitter._id })).status,
        "approved"
      );

      const secondCollegeResponse = await request("/api/colleges", {
        method: "POST",
        token: secondOwnerToken,
        body: {
          name: `Second Phase 1 College ${unique}`,
          state: "Test State",
          city: "Other City",
        },
      });
      assert.equal(secondCollegeResponse.status, 201);
      const secondCollegeId = secondCollegeResponse.payload.college._id;
      createdCollegeIds.push(secondCollegeId);
      assert.equal(
        (
          await request(`/api/colleges/${secondCollegeId}/verification`, {
            method: "POST",
            token: adminToken,
            body: { action: "approve" },
          })
        ).status,
        200
      );
      assert.equal(
        (
          await request(`/api/colleges/${secondCollegeId}/memberships`, {
            token: submitterToken,
          })
        ).status,
        403
      );
      assert.equal(
        (
          await request(`/api/colleges/${collegeId}/memberships`, {
            token: secondOwnerToken,
          })
        ).status,
        403
      );

      const joinResponse = await request(`/api/colleges/${collegeId}/memberships`, {
        method: "POST",
        token: studentToken,
        body: { role: "college_admin", user: submitter._id },
      });
      assert.equal(joinResponse.status, 201);
      assert.equal(joinResponse.payload.membership.role, "student");
      assert.equal(joinResponse.payload.membership.status, "pending");
      assert.equal(
        (
          await request(`/api/colleges/${collegeId}/memberships`, {
            token: studentToken,
          })
        ).status,
        403
      );

      const listResponse = await request(
        `/api/colleges/${collegeId}/memberships?status=pending`,
        { token: submitterToken }
      );
      assert.equal(listResponse.status, 200);
      const studentMembership = listResponse.payload.items.find(
        (item) => String(item.user?._id) === String(student._id)
      );
      assert.ok(studentMembership);
      assert.equal(studentMembership.user.email, undefined);
      const updateMembership = (action) =>
        request(
          `/api/colleges/${collegeId}/memberships/${studentMembership._id}`,
          { method: "PATCH", token: submitterToken, body: { action } }
        );

      const createAudit = AuditLog.create;
      let failedApproval;
      AuditLog.create = async () => {
        throw new Error("Forced audit write failure");
      };
      try {
        failedApproval = await updateMembership("approve");
      } finally {
        AuditLog.create = createAudit;
      }
      assert.equal(failedApproval.status, 500);
      assert.equal(
        (
          await OrganizationMembership.findById(studentMembership._id)
        ).status,
        "pending"
      );
      assert.equal(
        await AuditLog.countDocuments({
          college: collegeId,
          entityId: studentMembership._id,
          action: "membership.approved",
        }),
        0
      );

      const rejectedMembership = await updateMembership("reject");
      assert.equal(rejectedMembership.status, 200);
      assert.equal(rejectedMembership.payload.membership.status, "rejected");
      const rejectionAudit = await AuditLog.findOne({
        college: collegeId,
        entityId: studentMembership._id,
        action: "membership.rejected",
      });
      assert.equal(String(rejectionAudit.actor), String(submitter._id));
      assert.equal(rejectionAudit.fromStatus, "pending");
      assert.equal(rejectionAudit.toStatus, "rejected");

      const renewedJoin = await request(`/api/colleges/${collegeId}/memberships`, {
        method: "POST",
        token: studentToken,
        body: {},
      });
      assert.equal(renewedJoin.status, 201);
      assert.equal(renewedJoin.payload.membership.status, "pending");
      assert.equal((await updateMembership("approve")).status, 200);
      const promoted = await updateMembership("promote_to_event_coordinator");
      assert.equal(promoted.status, 200);
      assert.equal(promoted.payload.membership.role, "event_coordinator");
      assert.equal((await updateMembership("demote_to_student")).status, 200);
      assert.equal((await updateMembership("suspend")).status, 200);
      assert.equal((await updateMembership("restore")).status, 200);

      const profileUpdate = await request(`/api/colleges/${collegeId}`, {
        method: "PATCH",
        token: submitterToken,
        body: { address: "Updated address" },
      });
      assert.equal(profileUpdate.status, 200);
      assert.equal(profileUpdate.payload.college.address, "Updated address");
      assert.equal(
        (
          await request(`/api/colleges/${collegeId}`, {
            method: "PATCH",
            token: studentToken,
            body: { address: "Cross-college update" },
          })
        ).status,
        403
      );

      const rejectionCollegeResponse = await request("/api/colleges", {
        method: "POST",
        token: studentToken,
        body: {
          name: `Rejection Test College ${unique}`,
          state: "Test State",
          city: "Rejection City",
        },
      });
      assert.equal(rejectionCollegeResponse.status, 201);
      const rejectionCollegeId = rejectionCollegeResponse.payload.college._id;
      createdCollegeIds.push(rejectionCollegeId);

      const rejected = await request(
        `/api/colleges/${rejectionCollegeId}/verification`,
        {
          method: "POST",
          token: adminToken,
          body: { action: "reject", note: "Needs further review" },
        }
      );
      assert.equal(rejected.status, 200);
      assert.equal(rejected.payload.college.status, "rejected");
      assert.equal(
        (
          await OrganizationMembership.findOne({
            college: rejectionCollegeId,
            user: student._id,
          })
        ).status,
        "rejected"
      );
      const resubmitted = await request(`/api/colleges/${rejectionCollegeId}`, {
        method: "PATCH",
        token: studentToken,
        body: { city: "Updated City" },
      });
      assert.equal(resubmitted.status, 200);
      assert.equal(resubmitted.payload.college.status, "pending");
      assert.equal(
        (
          await request(`/api/colleges/${rejectionCollegeId}/verification`, {
            method: "POST",
            token: adminToken,
            body: { action: "approve" },
          })
        ).status,
        200
      );
      assert.ok(
        (await AuditLog.countDocuments({ college: rejectionCollegeId })) >= 3
      );

      assert.equal(
        (
          await request(`/api/colleges/${collegeId}/memberships`, {
            token: undefined,
          })
        ).status,
        401
      );

      const authEmail = `phase1-auth-${unique}@example.test`;
      assert.equal(
        (
          await request("/api/auth/register", {
            method: "POST",
            body: { name: "Legacy User", email: authEmail, password: "password123" },
          })
        ).status,
        201
      );
      const login = await request("/api/auth/login", {
        method: "POST",
        body: { email: authEmail, password: "password123" },
      });
      assert.equal(login.status, 200);
      const registeredUserId = login.payload.userId;
      createdUserIds.push(registeredUserId);
      const oldRequest = await request("/api/user/request", {
        method: "POST",
        token: login.payload.token,
        body: { bloodGroup: "A+", units: 1 },
      });
      assert.equal(oldRequest.status, 200);
      assert.equal(
        (await request("/api/user/requests", { token: login.payload.token })).status,
        200
      );

      assert.equal((await User.findById(submitter._id)).role, "user");
    } finally {
      if (mongoose.connection.readyState === 1 && createdCollegeIds.length) {
        await AuditLog.deleteMany({ college: { $in: createdCollegeIds } });
        await OrganizationMembership.deleteMany({
          college: { $in: createdCollegeIds },
        });
        await College.deleteMany({ _id: { $in: createdCollegeIds } });
      }
      if (mongoose.connection.readyState === 1 && createdUserIds.length) {
        await BloodRequest.deleteMany({ user: { $in: createdUserIds } });
        await User.deleteMany({ _id: { $in: createdUserIds } });
      }
      if (mongoose.connection.readyState === 1 && emails.length) {
        await User.deleteMany({ email: { $in: emails } });
      }
      if (server) await new Promise((resolve) => server.close(resolve));
      await mongoose.disconnect();
    }
  }
);
