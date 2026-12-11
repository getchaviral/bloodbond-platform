const mongoose = require("mongoose");
const College = require("../models/College");
const OrganizationMembership = require("../models/OrganizationMembership");

function createOrganizationAuthorization({
  CollegeModel = College,
  MembershipModel = OrganizationMembership,
} = {}) {
  return function authorizeCollegeRoles(roles = ["college_admin"]) {
    return async (req, res, next) => {
      const { collegeId } = req.params;
      if (!mongoose.isValidObjectId(collegeId)) {
        return res.status(400).json({ message: "Invalid college ID" });
      }

      try {
        const college = await CollegeModel.findById(collegeId).select("status");
        if (!college) {
          return res.status(404).json({ message: "College not found" });
        }
        if (college.status !== "verified") {
          return res.status(403).json({ message: "College is not active" });
        }

        const membership = await MembershipModel.findOne({
          college: college._id,
          user: req.user.id,
          status: "approved",
          role: { $in: roles },
        }).select("_id role");

        if (!membership) {
          return res.status(403).json({ message: "College permission required" });
        }

        req.college = { id: college._id, role: membership.role };
        return next();
      } catch (error) {
        return next(error);
      }
    };
  };
}

const authorizeCollegeRoles = createOrganizationAuthorization();

module.exports = authorizeCollegeRoles;
module.exports.createOrganizationAuthorization =
  createOrganizationAuthorization;
