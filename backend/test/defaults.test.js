import test from "node:test";
import assert from "node:assert/strict";
import { createInitialSettings, defaultProjects, defaultServices } from "../src/defaults.js";
import { validContactNumber, validHttpsLink, validVideoUrl, validateTextArray } from "../src/validation.js";

test("first-run admin settings leave personal and contact fields for the owner to fill", () => {
  const settings = createInitialSettings();
  for (const field of ["name", "positioning", "email", "phone", "whatsapp", "linkedin", "booking", "seoTitle", "seoDescription", "about"]) {
    assert.equal(settings[field], "");
  }
  assert.ok(settings.tools.length > 0);
  assert.ok(settings.onboardingSteps.length > 0);
});

test("first-run project cards are editable placeholders and stay hidden until approved", () => {
  assert.equal(defaultProjects.length, 4);
  assert.deepEqual(defaultProjects.map((project) => project.visible), [false, false, false, false]);
  assert.ok(defaultProjects.every((project) => project.problem.startsWith("[")));
  assert.equal(defaultServices.length, 6);
});

test("admin link validation accepts HTTPS and placeholders but rejects unsafe protocols", () => {
  assert.equal(validHttpsLink("https://www.linkedin.com/in/example"), true);
  assert.equal(validHttpsLink("[your booking link]"), true);
  assert.equal(validHttpsLink("javascript:alert(1)"), false);
  assert.equal(validVideoUrl("https://www.youtube.com/watch?v=abc123"), true);
  assert.equal(validVideoUrl("https://example.com/embed/abc123"), false);
});

test("phone and WhatsApp contact numbers accept international formats and reject invalid numbers", () => {
  assert.equal(validContactNumber("+254 712 345 678"), true);
  assert.equal(validContactNumber("[Your WhatsApp number]"), true);
  assert.equal(validContactNumber("call-me"), false);
  assert.equal(validContactNumber("123456"), false);
  assert.equal(validContactNumber("1".repeat(16)), false);
});

test("admin list validation rejects non-string entries and oversized lists", () => {
  assert.equal(validateTextArray(["First step", "Second step"], 100), true);
  assert.equal(validateTextArray(["x".repeat(101)], 100), false);
  assert.equal(validateTextArray(["valid", 7], 100), false);
});
