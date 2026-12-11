const HttpError = require("../utils/HttpError");

const COLLEGE_FIELDS = new Set([
  "name",
  "state",
  "city",
  "address",
  "website",
]);

function assertObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "A JSON object is required");
  }
}

function readString(value, field, { required = false, max = 500 } = {}) {
  if (value === undefined) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  if (typeof value !== "string") {
    throw new HttpError(400, `${field} must be a string`);
  }

  const normalized = value.trim();
  if (required && !normalized) {
    throw new HttpError(400, `${field} is required`);
  }
  if (normalized.length > max) {
    throw new HttpError(400, `${field} must be at most ${max} characters`);
  }
  return normalized;
}

function parseCollegePayload(body, { partial = false } = {}) {
  assertObject(body);
  for (const field of Object.keys(body)) {
    if (!COLLEGE_FIELDS.has(field)) {
      throw new HttpError(400, `Unexpected field: ${field}`);
    }
  }

  const parsed = {
    name: readString(body.name, "name", {
      required: !partial || body.name !== undefined,
      max: 180,
    }),
    state: readString(body.state, "state", {
      required: !partial || body.state !== undefined,
      max: 100,
    }),
    city: readString(body.city, "city", {
      required: !partial || body.city !== undefined,
      max: 100,
    }),
    address: readString(body.address, "address", { max: 500 }),
    website: readString(body.website, "website", { max: 300 }),
  };

  if (partial && Object.values(parsed).every((value) => value === undefined)) {
    throw new HttpError(400, "At least one college profile field is required");
  }

  if (parsed.website) {
    let url;
    try {
      url = new URL(parsed.website);
    } catch {
      throw new HttpError(400, "website must be a valid HTTP or HTTPS URL");
    }
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
      throw new HttpError(400, "website must be a valid HTTP or HTTPS URL");
    }
    parsed.website = url.toString();
  }

  return Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => value !== undefined)
  );
}

function parseVerificationDecision(body) {
  assertObject(body);
  const allowedFields = new Set(["action", "note"]);
  for (const field of Object.keys(body)) {
    if (!allowedFields.has(field)) {
      throw new HttpError(400, `Unexpected field: ${field}`);
    }
  }
  if (!["approve", "reject", "suspend"].includes(body.action)) {
    throw new HttpError(400, "action must be approve, reject, or suspend");
  }

  return {
    action: body.action,
    note: readString(body.note, "note", { max: 500 }) || "",
  };
}

function parseMembershipAction(body) {
  assertObject(body);
  const allowedFields = new Set(["action"]);
  for (const field of Object.keys(body)) {
    if (!allowedFields.has(field)) {
      throw new HttpError(400, `Unexpected field: ${field}`);
    }
  }

  const actions = [
    "approve",
    "reject",
    "suspend",
    "restore",
    "promote_to_event_coordinator",
    "demote_to_student",
  ];
  if (!actions.includes(body.action)) {
    throw new HttpError(400, "Invalid membership action");
  }
  return body.action;
}

function parsePagination(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 25);
  if (!Number.isInteger(page) || page < 1) {
    throw new HttpError(400, "page must be a positive integer");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new HttpError(400, "limit must be an integer between 1 and 100");
  }
  return { page, limit };
}

module.exports = {
  parseCollegePayload,
  parseVerificationDecision,
  parseMembershipAction,
  parsePagination,
};
