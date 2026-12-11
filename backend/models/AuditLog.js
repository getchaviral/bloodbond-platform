const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    college: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "College",
      required: true,
      immutable: true,
    },
    action: {
      type: String,
      required: true,
      enum: [
        "college.submitted",
        "college.profile_updated",
        "college.resubmitted",
        "college.approved",
        "college.rejected",
        "college.suspended",
        "membership.requested",
        "membership.approved",
        "membership.rejected",
        "membership.suspended",
        "membership.restored",
        "membership.role_changed",
      ],
      immutable: true,
    },
    entityType: {
      type: String,
      enum: ["college", "membership"],
      required: true,
      immutable: true,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    fromStatus: {
      type: String,
      default: null,
      immutable: true,
    },
    toStatus: {
      type: String,
      default: null,
      immutable: true,
    },
    fromRole: {
      type: String,
      default: null,
      immutable: true,
    },
    toRole: {
      type: String,
      default: null,
      immutable: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index(
  { college: 1, createdAt: -1 },
  { name: "college_audit_created_at" }
);
auditLogSchema.index(
  { actor: 1, createdAt: -1 },
  { name: "actor_audit_created_at" }
);

module.exports = mongoose.model("AuditLog", auditLogSchema);
