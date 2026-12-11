const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "college_route_auth_test_secret";
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS || "http://localhost:5173";

const createApp = require("../app");

function createServer() {
  return createApp().listen(0);
}

function getBaseUrl(server) {
  return `http://127.0.0.1:${server.address().port}`;
}

async function closeServer(server) {
  await new Promise((resolve) => server.close(resolve));
}

test("college submission, verification, and membership routes require authentication", async () => {
  const server = createServer();
  try {
    const routes = [
      ["/api/colleges", "POST"],
      ["/api/colleges/507f1f77bcf86cd799439011/verification", "POST"],
      ["/api/colleges/507f1f77bcf86cd799439011/memberships", "GET"],
    ];

    for (const [path, method] of routes) {
      const response = await fetch(`${getBaseUrl(server)}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify({}) : undefined,
      });
      assert.equal(response.status, 401);
    }
  } finally {
    await closeServer(server);
  }
});

test("organization route rejects malformed college IDs before database access", async () => {
  const server = createServer();
  const token = jwt.sign(
    { id: "507f1f77bcf86cd799439022", role: "user" },
    process.env.JWT_SECRET
  );
  try {
    const response = await fetch(
      `${getBaseUrl(server)}/api/colleges/not-an-object-id/memberships`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).message, "Invalid college ID");
  } finally {
    await closeServer(server);
  }
});
