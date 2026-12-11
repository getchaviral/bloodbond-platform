const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseCollegePayload,
  parseVerificationDecision,
  parseMembershipAction,
  parsePagination,
} = require("../validators/collegeValidators");

test("college creation requires name, state, and city and trims values", () => {
  assert.deepEqual(
    parseCollegePayload({
      name: "  Example College ",
      state: " Delhi ",
      city: " New Delhi ",
    }),
    {
      name: "Example College",
      state: "Delhi",
      city: "New Delhi",
    }
  );
  assert.throws(() => parseCollegePayload({ name: "College" }), {
    status: 400,
    message: "state is required",
  });
});

test("college profile updates reject empty required fields and unknown fields", () => {
  assert.throws(() => parseCollegePayload({ name: " " }, { partial: true }), {
    status: 400,
    message: "name is required",
  });
  assert.throws(
    () => parseCollegePayload({ name: "College", role: "admin" }, { partial: true }),
    { status: 400, message: "Unexpected field: role" }
  );
  assert.throws(() => parseCollegePayload({}, { partial: true }), {
    status: 400,
    message: "At least one college profile field is required",
  });
});

test("college website accepts only HTTP and HTTPS URLs", () => {
  assert.equal(
    parseCollegePayload({
      name: "College",
      state: "State",
      city: "City",
      website: "https://example.edu",
    }).website,
    "https://example.edu/"
  );
  assert.throws(
    () =>
      parseCollegePayload({
        name: "College",
        state: "State",
        city: "City",
        website: "javascript:alert(1)",
      }),
    { status: 400 }
  );
});

test("verification and membership actions are allow-listed", () => {
  assert.deepEqual(parseVerificationDecision({ action: "approve" }), {
    action: "approve",
    note: "",
  });
  assert.throws(
    () => parseVerificationDecision({ action: "approve", status: "verified" }),
    { status: 400, message: "Unexpected field: status" }
  );
  assert.equal(
    parseMembershipAction({ action: "promote_to_event_coordinator" }),
    "promote_to_event_coordinator"
  );
  assert.throws(() => parseMembershipAction({ action: "make_admin" }), {
    status: 400,
    message: "Invalid membership action",
  });
});

test("pagination is bounded", () => {
  assert.deepEqual(parsePagination({ page: "2", limit: "50" }), {
    page: 2,
    limit: 50,
  });
  assert.throws(() => parsePagination({ limit: "1000" }), { status: 400 });
});
