const mongoose = require("mongoose");
const HttpError = require("../utils/HttpError");
const collegeService = require("../services/collegeService");
const {
  parseCollegePayload,
  parseVerificationDecision,
  parseMembershipAction,
  parsePagination,
} = require("../validators/collegeValidators");

function handleError(res, error) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ message: error.message });
  }
  if (error?.code === 11000) {
    return res
      .status(409)
      .json({ message: "A college with this name and location already exists" });
  }
  console.error("College API error:", error);
  return res.status(500).json({ message: "Server error" });
}

function controller(action) {
  return async (req, res) => {
    try {
      await action(req, res);
    } catch (error) {
      handleError(res, error);
    }
  };
}

function requireObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    throw new HttpError(400, `Invalid ${label}`);
  }
}

function collegeResponse(college) {
  return {
    _id: college._id,
    name: college.name,
    state: college.state,
    city: college.city,
    address: college.address,
    website: college.website,
    status: college.status,
    createdAt: college.createdAt,
    updatedAt: college.updatedAt,
  };
}

exports.listPublic = controller(async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search.length > 100) {
    throw new HttpError(400, "search must be at most 100 characters");
  }
  const result = await collegeService.listColleges({ page, limit, search });
  return res.json({
    ...result,
    items: result.items.map(collegeResponse),
  });
});

exports.listAdmin = controller(async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const result = await collegeService.listColleges({
    page,
    limit,
    includeUnverified: true,
  });
  return res.json({
    ...result,
    items: result.items.map((college) => ({
      ...collegeResponse(college),
      submittedBy: college.submittedBy,
    })),
  });
});

exports.create = controller(async (req, res) => {
  const fields = parseCollegePayload(req.body);
  const result = await collegeService.createCollege(req.user.id, fields);
  return res.status(201).json({
    message: "College submitted for verification",
    college: collegeResponse(result.college),
    membership: {
      _id: result.membership._id,
      role: result.membership.role,
      status: result.membership.status,
    },
  });
});

exports.getPublic = controller(async (req, res) => {
  requireObjectId(req.params.collegeId, "college ID");
  const college = await collegeService.getPublicCollege(req.params.collegeId);
  return res.json(collegeResponse(college));
});

exports.getMine = controller(async (req, res) => {
  const memberships = await collegeService.getMyMemberships(req.user.id);
  return res.json({
    memberships: memberships.map((membership) => ({
      _id: membership._id,
      role: membership.role,
      status: membership.status,
      reviewedAt: membership.reviewedAt,
      createdAt: membership.createdAt,
      college: membership.college
        ? {
            _id: membership.college._id,
            name: membership.college.name,
            state: membership.college.state,
            city: membership.college.city,
            status: membership.college.status,
          }
        : null,
    })),
  });
});

exports.updateProfile = controller(async (req, res) => {
  requireObjectId(req.params.collegeId, "college ID");
  const fields = parseCollegePayload(req.body, { partial: true });
  const college = await collegeService.updateCollegeProfile(
    req.user.id,
    req.params.collegeId,
    fields
  );
  return res.json({
    message: "College profile updated",
    college: collegeResponse(college),
  });
});

exports.review = controller(async (req, res) => {
  requireObjectId(req.params.collegeId, "college ID");
  const decision = parseVerificationDecision(req.body);
  const college = await collegeService.reviewCollege(
    req.user.id,
    req.params.collegeId,
    decision
  );
  const actionMessage = {
    approve: "College approved",
    reject: "College rejected",
    suspend: "College suspended",
  };
  return res.json({
    message: actionMessage[decision.action],
    college: collegeResponse(college),
  });
});

exports.requestMembership = controller(async (req, res) => {
  requireObjectId(req.params.collegeId, "college ID");
  const membership = await collegeService.requestMembership(
    req.user.id,
    req.params.collegeId
  );
  return res.status(201).json({
    message: "Membership request submitted",
    membership: {
      _id: membership._id,
      college: membership.college,
      role: membership.role,
      status: membership.status,
      createdAt: membership.createdAt,
    },
  });
});

exports.listMemberships = controller(async (req, res) => {
  const { page, limit } = parsePagination(req.query);
  const allowedStatuses = ["pending", "approved", "rejected", "suspended"];
  const status = req.query.status;
  if (status && !allowedStatuses.includes(status)) {
    throw new HttpError(400, "Invalid membership status");
  }
  const result = await collegeService.listMemberships(req.params.collegeId, {
    page,
    limit,
    status,
  });
  return res.json(result);
});

exports.updateMembership = controller(async (req, res) => {
  requireObjectId(req.params.membershipId, "membership ID");
  const action = parseMembershipAction(req.body);
  const membership = await collegeService.updateMembership(
    req.user.id,
    req.params.collegeId,
    req.params.membershipId,
    action
  );
  return res.json({
    message: "Membership updated",
    membership: {
      _id: membership._id,
      college: membership.college,
      role: membership.role,
      status: membership.status,
      reviewedAt: membership.reviewedAt,
      updatedAt: membership.updatedAt,
    },
  });
});
