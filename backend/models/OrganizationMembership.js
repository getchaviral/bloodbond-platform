const mongoose = require("mongoose");

const organizationMembershipSchema = new mongoose.Schema(
  {
    college: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "College",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: ["student", "college_admin", "event_coordinator"],
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "suspended"],
      default: "pending",
      required: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

organizationMembershipSchema.index(
  { college: 1, user: 1 },
  { unique: true, name: "college_user_membership_unique" }
);
organizationMembershipSchema.index(
  { college: 1, status: 1, createdAt: -1 },
  { name: "college_membership_status_created_at" }
);
organizationMembershipSchema.index(
  { user: 1, status: 1 },
  { name: "user_membership_status" }
);

module.exports = mongoose.model(
  "OrganizationMembership",
  organizationMembershipSchema
);
