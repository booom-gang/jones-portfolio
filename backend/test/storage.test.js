import test from "node:test";
import assert from "node:assert/strict";
import { assertStorageEnvironment } from "../src/storage.js";

test("R2 storage requires credentials, a bucket, and an HTTPS endpoint", () => {
  assert.throws(
    () => assertStorageEnvironment({}),
    /R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET/
  );

  const validEnvironment = {
    R2_ENDPOINT: "https://account-id.r2.cloudflarestorage.com",
    R2_ACCESS_KEY_ID: "test-access-key",
    R2_SECRET_ACCESS_KEY: "test-secret-key",
    R2_BUCKET: "private-test-bucket"
  };
  assert.doesNotThrow(() => assertStorageEnvironment(validEnvironment));
  assert.throws(
    () => assertStorageEnvironment({ ...validEnvironment, R2_ENDPOINT: "http://account-id.r2.cloudflarestorage.com" }),
    /HTTPS URL/
  );
});
