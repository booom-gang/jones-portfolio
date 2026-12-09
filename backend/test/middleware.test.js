import test from "node:test";
import assert from "node:assert/strict";
import { requireSameOrigin } from "../src/middleware.js";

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
