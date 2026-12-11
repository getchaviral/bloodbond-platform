const mongoose = require("mongoose");

const collegeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    nameNormalized: {
      type: String,
      required: true,
      select: false,
    },
    state: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    stateNormalized: {
      type: String,
      required: true,
      select: false,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    cityNormalized: {
      type: String,
      required: true,
      select: false,
    },
    address: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    website: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    status: {
      type: String,
      enum: ["pending", "verified", "rejected", "suspended"],
      default: "pending",
      required: true,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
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
    reviewNote: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
      select: false,
    },
  },
  { timestamps: true }
);

collegeSchema.pre("validate", function normalizeCollegeFields() {
  this.nameNormalized = this.name?.trim().toLocaleLowerCase("en");
  this.stateNormalized = this.state?.trim().toLocaleLowerCase("en");
  this.cityNormalized = this.city?.trim().toLocaleLowerCase("en");
});

collegeSchema.index(
  { nameNormalized: 1, stateNormalized: 1, cityNormalized: 1 },
  { unique: true, name: "college_identity_unique" }
);
collegeSchema.index(
  { status: 1, createdAt: -1 },
  { name: "college_status_created_at" }
);

module.exports = mongoose.model("College", collegeSchema);
