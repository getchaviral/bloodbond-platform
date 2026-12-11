const test = require("node:test");
const assert = require("node:assert/strict");
const { createOrganizationAuthorization } = require("../middleware/organizationAuthorization");

function queryResult(value) {
  return { select: async () => value };
}

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("college authorization grants only an approved role in the requested college", async () => {
  const collegeId = "507f1f77bcf86cd799439011";
  const authorization = createOrganizationAuthorization({
    CollegeModel: {
      findById: () => queryResult({ _id: collegeId, status: "verified" }),
    },
    MembershipModel: {
      findOne: (filter) => {
        assert.equal(String(filter.college), collegeId);
        assert.equal(filter.user, "507f1f77bcf86cd799439022");
        assert.equal(filter.status, "approved");
        assert.deepEqual(filter.role.$in, ["college_admin"]);
        return queryResult({ _id: "membership-id", role: "college_admin" });
      },
    },
  })(["college_admin"]);

  const req = {
    params: { collegeId },
    user: { id: "507f1f77bcf86cd799439022" },
  };
  const res = createResponse();
  let nextCalled = false;
  await authorization(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.college, { id: collegeId, role: "college_admin" });
});

test("college authorization denies users without an approved membership", async () => {
  const collegeId = "507f1f77bcf86cd799439011";
  const authorization = createOrganizationAuthorization({
    CollegeModel: {
      findById: () => queryResult({ _id: collegeId, status: "verified" }),
    },
    MembershipModel: {
      findOne: () => queryResult(null),
    },
  })(["college_admin"]);
  const res = createResponse();

  await authorization(
    {
      params: { collegeId },
      user: { id: "507f1f77bcf86cd799439022" },
    },
    res,
    () => assert.fail("next must not be called for a non-member")
  );

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, "College permission required");
});

test("college authorization rejects invalid and unverified college IDs", async () => {
  const authorization = createOrganizationAuthorization({
    CollegeModel: {
      findById: () => queryResult({ _id: "507f1f77bcf86cd799439011", status: "pending" }),
    },
    MembershipModel: {
      findOne: () => queryResult({ role: "college_admin" }),
    },
  })(["college_admin"]);

  const invalidRes = createResponse();
  await authorization(
    { params: { collegeId: "invalid" }, user: { id: "user-id" } },
    invalidRes,
    () => assert.fail("next must not be called for invalid ID")
  );
  assert.equal(invalidRes.statusCode, 400);

  const pendingRes = createResponse();
  await authorization(
    {
      params: { collegeId: "507f1f77bcf86cd799439011" },
      user: { id: "user-id" },
    },
    pendingRes,
    () => assert.fail("next must not be called for a pending college")
  );
  assert.equal(pendingRes.statusCode, 403);
});
