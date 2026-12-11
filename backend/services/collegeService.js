const mongoose = require("mongoose");
const College = require("../models/College");
const OrganizationMembership = require("../models/OrganizationMembership");
const AuditLog = require("../models/AuditLog");
const HttpError = require("../utils/HttpError");

const PUBLIC_COLLEGE_FIELDS =
  "name state city address website status createdAt updatedAt";

async function inTransaction(callback) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function writeAudit(session, entry) {
  await AuditLog.create([entry], { session });
}

function mapDuplicate(error, message) {
  if (error?.code === 11000) {
    throw new HttpError(409, message);
  }
  throw error;
}

async function createCollege(userId, fields) {
  try {
    return await inTransaction(async (session) => {
      const [college] = await College.create(
        [{ ...fields, submittedBy: userId, status: "pending" }],
        { session }
      );
      const [membership] = await OrganizationMembership.create(
        [
          {
            college: college._id,
            user: userId,
            role: "college_admin",
            status: "pending",
          },
        ],
        { session }
      );

      await writeAudit(session, {
        actor: userId,
        college: college._id,
        action: "college.submitted",
        entityType: "college",
        entityId: college._id,
        toStatus: "pending",
      });

      return { college, membership };
    });
  } catch (error) {
    mapDuplicate(error, "A college with this name and location already exists");
  }
}

async function listColleges({ page, limit, search, includeUnverified = false }) {
  const filter = includeUnverified ? {} : { status: "verified" };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.name = { $regex: escaped, $options: "i" };
  }

  const [items, total] = await Promise.all([
    College.find(filter)
      .select(includeUnverified ? `${PUBLIC_COLLEGE_FIELDS} submittedBy` : PUBLIC_COLLEGE_FIELDS)
      .sort({ name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    College.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}

async function getPublicCollege(collegeId) {
  const college = await College.findOne({
    _id: collegeId,
    status: "verified",
  }).select(PUBLIC_COLLEGE_FIELDS);
  if (!college) throw new HttpError(404, "College not found");
  return college;
}

async function getMyMemberships(userId) {
  return OrganizationMembership.find({ user: userId })
    .select("college role status reviewedAt createdAt updatedAt")
    .populate("college", "name state city status")
    .sort({ createdAt: -1 });
}

async function updateCollegeProfile(userId, collegeId, fields) {
  try {
    return await inTransaction(async (session) => {
      const college = await College.findById(collegeId).session(session);
      if (!college) throw new HttpError(404, "College not found");

      const isSubmitter =
        college.submittedBy.toString() === String(userId) &&
        ["pending", "rejected"].includes(college.status);
      let isCollegeAdmin = false;
      if (college.status === "verified") {
        isCollegeAdmin = Boolean(
          await OrganizationMembership.exists({
            college: college._id,
            user: userId,
            role: "college_admin",
            status: "approved",
          }).session(session)
        );
      }

      if (!isSubmitter && !isCollegeAdmin) {
        throw new HttpError(403, "College permission required");
      }

      const oldStatus = college.status;
      Object.assign(college, fields);
      if (isSubmitter && oldStatus === "rejected") {
        college.status = "pending";
        college.reviewedBy = null;
        college.reviewedAt = null;
        college.reviewNote = "";

        const initialAdmin = await OrganizationMembership.findOne({
          college: college._id,
          user: userId,
          role: "college_admin",
          status: "rejected",
        }).session(session);
        if (!initialAdmin) {
          throw new HttpError(409, "Initial college administrator membership is missing");
        }
        initialAdmin.status = "pending";
        initialAdmin.reviewedBy = null;
        initialAdmin.reviewedAt = null;
        await initialAdmin.save({ session });
        await writeAudit(session, {
          actor: userId,
          college: college._id,
          action: "membership.requested",
          entityType: "membership",
          entityId: initialAdmin._id,
          fromStatus: "rejected",
          toStatus: "pending",
          fromRole: "college_admin",
          toRole: "college_admin",
        });
      }

      await college.save({ session });
      await writeAudit(session, {
        actor: userId,
        college: college._id,
        action:
          isSubmitter && oldStatus === "rejected"
            ? "college.resubmitted"
            : "college.profile_updated",
        entityType: "college",
        entityId: college._id,
        fromStatus: oldStatus,
        toStatus: college.status,
      });
      return college;
    });
  } catch (error) {
    mapDuplicate(error, "A college with this name and location already exists");
  }
}

async function reviewCollege(adminId, collegeId, { action, note }) {
  return inTransaction(async (session) => {
    const college = await College.findById(collegeId).session(session);
    if (!college) throw new HttpError(404, "College not found");

    const previousStatus = college.status;
    if (action === "approve") {
      if (!["pending", "suspended"].includes(previousStatus)) {
        throw new HttpError(409, `Cannot approve college in ${previousStatus} state`);
      }
      college.status = "verified";
    } else if (action === "reject") {
      if (previousStatus !== "pending") {
        throw new HttpError(409, `Cannot reject college in ${previousStatus} state`);
      }
      college.status = "rejected";
    } else {
      if (previousStatus !== "verified") {
        throw new HttpError(409, `Cannot suspend college in ${previousStatus} state`);
      }
      college.status = "suspended";
    }

    college.reviewedBy = adminId;
    college.reviewedAt = new Date();
    college.reviewNote = note;
    await college.save({ session });

    if (action === "approve" && previousStatus === "pending") {
      const initialAdmin = await OrganizationMembership.findOne({
        college: college._id,
        user: college.submittedBy,
        role: "college_admin",
        status: "pending",
      }).session(session);
      if (!initialAdmin) {
        throw new HttpError(409, "Initial college administrator membership is missing");
      }
      initialAdmin.status = "approved";
      initialAdmin.reviewedBy = adminId;
      initialAdmin.reviewedAt = college.reviewedAt;
      await initialAdmin.save({ session });
      await writeAudit(session, {
        actor: adminId,
        college: college._id,
        action: "membership.approved",
        entityType: "membership",
        entityId: initialAdmin._id,
        fromStatus: "pending",
        toStatus: "approved",
      });
    } else if (action === "reject") {
      const initialAdmin = await OrganizationMembership.findOne({
        college: college._id,
        user: college.submittedBy,
        role: "college_admin",
        status: "pending",
      }).session(session);
      if (initialAdmin) {
        initialAdmin.status = "rejected";
        initialAdmin.reviewedBy = adminId;
        initialAdmin.reviewedAt = college.reviewedAt;
        await initialAdmin.save({ session });
        await writeAudit(session, {
          actor: adminId,
          college: college._id,
          action: "membership.rejected",
          entityType: "membership",
          entityId: initialAdmin._id,
          fromStatus: "pending",
          toStatus: "rejected",
        });
      }
    }

    await writeAudit(session, {
      actor: adminId,
      college: college._id,
      action: `college.${action === "approve" ? "approved" : action === "reject" ? "rejected" : "suspended"}`,
      entityType: "college",
      entityId: college._id,
      fromStatus: previousStatus,
      toStatus: college.status,
    });
    return college;
  });
}

async function requestMembership(userId, collegeId) {
  return inTransaction(async (session) => {
    const college = await College.findOne({
      _id: collegeId,
      status: "verified",
    }).session(session);
    if (!college) throw new HttpError(404, "Verified college not found");

    let membership = await OrganizationMembership.findOne({
      college: college._id,
      user: userId,
    }).session(session);
    if (membership && membership.status !== "rejected") {
      throw new HttpError(409, "A membership already exists for this college");
    }

    const previousStatus = membership?.status || null;
    if (membership) {
      membership.role = "student";
      membership.status = "pending";
      membership.reviewedBy = null;
      membership.reviewedAt = null;
      await membership.save({ session });
    } else {
      [membership] = await OrganizationMembership.create(
        [
          {
            college: college._id,
            user: userId,
            role: "student",
            status: "pending",
          },
        ],
        { session }
      );
    }

    await writeAudit(session, {
      actor: userId,
      college: college._id,
      action: "membership.requested",
      entityType: "membership",
      entityId: membership._id,
      fromStatus: previousStatus,
      toStatus: "pending",
      fromRole: previousStatus ? "student" : null,
      toRole: "student",
    });
    return membership;
  });
}

async function listMemberships(collegeId, { page, limit, status }) {
  const filter = { college: collegeId };
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    OrganizationMembership.find(filter)
      .select("college user role status reviewedAt createdAt updatedAt")
      .populate("user", "name")
      .sort({ createdAt: -1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    OrganizationMembership.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}

async function updateMembership(adminId, collegeId, membershipId, action) {
  return inTransaction(async (session) => {
    const membership = await OrganizationMembership.findOne({
      _id: membershipId,
      college: collegeId,
    }).session(session);
    if (!membership) throw new HttpError(404, "Membership not found");
    if (membership.role === "college_admin") {
      throw new HttpError(403, "College administrator memberships require platform-admin review");
    }

    const previousStatus = membership.status;
    const previousRole = membership.role;
    if (action === "approve" || action === "reject") {
      if (membership.role !== "student" || previousStatus !== "pending") {
        throw new HttpError(409, `Cannot ${action} membership in its current state`);
      }
      membership.status = action === "approve" ? "approved" : "rejected";
    } else if (action === "suspend") {
      if (previousStatus !== "approved") {
        throw new HttpError(409, `Cannot suspend membership in ${previousStatus} state`);
      }
      membership.status = "suspended";
    } else if (action === "restore") {
      if (previousStatus !== "suspended") {
        throw new HttpError(409, `Cannot restore membership in ${previousStatus} state`);
      }
      membership.status = "approved";
    } else if (action === "promote_to_event_coordinator") {
      if (previousStatus !== "approved" || membership.role !== "student") {
        throw new HttpError(409, "Only an approved student can become an event coordinator");
      }
      membership.role = "event_coordinator";
    } else if (action === "demote_to_student") {
      if (previousStatus !== "approved" || membership.role !== "event_coordinator") {
        throw new HttpError(409, "Only an approved event coordinator can become a student");
      }
      membership.role = "student";
    }

    membership.reviewedBy = adminId;
    membership.reviewedAt = new Date();
    await membership.save({ session });

    let auditAction = "membership.role_changed";
    if (membership.status !== previousStatus) {
      auditAction = `membership.${membership.status}`;
      if (membership.status === "approved" && previousStatus === "suspended") {
        auditAction = "membership.restored";
      }
    }
    await writeAudit(session, {
      actor: adminId,
      college: collegeId,
      action: auditAction,
      entityType: "membership",
      entityId: membership._id,
      fromStatus: previousStatus,
      toStatus: membership.status,
      fromRole: previousRole,
      toRole: membership.role,
    });
    return membership;
  });
}

module.exports = {
  createCollege,
  listColleges,
  getPublicCollege,
  getMyMemberships,
  updateCollegeProfile,
  reviewCollege,
  requestMembership,
  listMemberships,
  updateMembership,
};
