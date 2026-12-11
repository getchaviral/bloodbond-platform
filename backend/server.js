const mongoose = require("mongoose");
const createApp = require("./app");

require("dotenv").config();

const app = createApp();
const PORT = process.env.PORT || 5000;

async function startServer() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required");
  }

  await mongoose.connect(process.env.MONGO_URI);
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid") {
    throw new Error(
      "MongoDB must be a replica set or sharded cluster to support transactions"
    );
  }

  console.log("MongoDB connected");
  console.log("Connected DB:", mongoose.connection.name);

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch(async (err) => {
  console.error("Application startup failed:", err.message);
  await mongoose.disconnect();
  process.exitCode = 1;
});
