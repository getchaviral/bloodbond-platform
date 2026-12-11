require("dotenv").config();
const mongoose = require("mongoose");
const College = require("../models/College");
const OrganizationMembership = require("../models/OrganizationMembership");
const AuditLog = require("../models/AuditLog");

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required");
  }

  await mongoose.connect(process.env.MONGO_URI);
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid") {
    throw new Error("MongoDB must be a replica set or sharded cluster");
  }

  await College.createIndexes();
  await OrganizationMembership.createIndexes();
  await AuditLog.createIndexes();
  console.log("Phase 1 indexes are present");
}

main()
  .catch((error) => {
    console.error("Phase 1 index setup failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
