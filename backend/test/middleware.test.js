import test from "node:test";
import assert from "node:assert/strict";
import { createAdminPasswordGuard, requireSameOrigin } from "../src/middleware.js";

test("admin password guard requires the password for each protected request", async () => {
  const statuses = [];
  let attachedAdmin;
  const req = {
    get: (name) => name === "x-admin-password" ? "correct horse battery staple" : undefined
  };
  const res = {
    status(code) {
      statuses.push(code);
      return this;
    },
    json() {
      return this;
    }
  };
  let nextCalled = false;
  const guard = createAdminPasswordGuard(async (password) => ({
    ok: password === "correct horse battery staple",
    locked: false,
    admin: { _id: "admin-id", email: "owner@example.com" }
  }));
  await guard(req, res, () => {
    nextCalled = true;
    attachedAdmin = req.admin;
  });

  assert.equal(nextCalled, true);
  assert.deepEqual(attachedAdmin, { sub: "admin-id", email: "owner@example.com" });
  assert.deepEqual(statuses, []);
});

test("admin password guard rejects missing and invalid passwords", async () => {
  for (const password of [undefined, "wrong"]) {
    let responseStatus;
    let nextCalled = false;
    const req = { get: (name) => name === "x-admin-password" ? password : undefined };
    const res = {
      status(code) {
        responseStatus = code;
        return this;
      },
      json() {
        return this;
      }
    };
    const guard = createAdminPasswordGuard(async () => ({ ok: false, locked: false }));
    await guard(req, res, () => { nextCalled = true; });
    assert.equal(responseStatus, 401);
    assert.equal(nextCalled, false);
  }
});

test("admin password guard preserves the password lockout response", async () => {
  let responseStatus;
  const guard = createAdminPasswordGuard(async () => ({ ok: false, locked: true }));
  await guard(
    { get: () => "locked-password" },
    {
      status(code) {
        responseStatus = code;
        return this;
      },
      json() {
        return this;
      }
    },
    () => assert.fail("A locked password must not authorize the request.")
  );
  assert.equal(responseStatus, 423);
});

test("same-origin middleware accepts configured frontend origins and rejects unknown origins", () => {
  const previousOrigins = process.env.FRONTEND_ORIGINS;
  process.env.FRONTEND_ORIGINS = "https://portfolio.vercel.app/, https://portfolio.example";

  function check(origin, host = "api.example") {
    let passed = false;
    let statusCode = 200;
    const req = {
      protocol: "https",
      get: (name) => name === "origin" ? origin : host
    };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      }
    };
    requireSameOrigin(req, res, () => { passed = true; });
    return { passed, statusCode };
  }

  try {
    assert.deepEqual(check("https://api.example", "api.example"), { passed: true, statusCode: 200 });
    assert.deepEqual(check("https://portfolio.vercel.app"), { passed: true, statusCode: 200 });
    assert.deepEqual(check("https://portfolio.example"), { passed: true, statusCode: 200 });
    assert.deepEqual(check("https://untrusted.example"), { passed: false, statusCode: 403 });
    assert.deepEqual(check(undefined), { passed: true, statusCode: 200 });
  } finally {
    if (previousOrigins === undefined) delete process.env.FRONTEND_ORIGINS;
    else process.env.FRONTEND_ORIGINS = previousOrigins;
  }
});
