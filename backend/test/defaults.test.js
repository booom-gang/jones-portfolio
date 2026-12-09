import test from "node:test";
import assert from "node:assert/strict";
import { defaultProjects } from "../src/defaults.js";
import { validHttpsLink, validVideoUrl, validateTextArray } from "../src/validation.js";

test("the public project seed contains exactly four ordered PDF cards", () => {
  assert.deepEqual(defaultProjects.map((project) => project.title), [
    "Inbox triage system",
    "Calendar and travel management",
    "Research brief",
    "Client onboarding pack"
  ]);
  for (const project of defaultProjects) {
    for (const line of [project.problem, project.whatIDid, project.result]) {
      assert.ok(line.trim().split(/\s+/).length < 20, `${project.title}: "${line}" must stay under 20 words`);
    }
    assert.ok(project.sourceFile.toLowerCase().endsWith(".pdf"));
    assert.ok(project.thumbnailFile.endsWith(".webp"));
  }
});

test("admin link validation accepts HTTPS and placeholders but rejects unsafe protocols", () => {
  assert.equal(validHttpsLink("https://www.linkedin.com/in/example"), true);
  assert.equal(validHttpsLink("[your booking link]"), true);
  assert.equal(validHttpsLink("javascript:alert(1)"), false);
  assert.equal(validVideoUrl("https://www.youtube.com/watch?v=abc123"), true);
  assert.equal(validVideoUrl("https://example.com/embed/abc123"), false);
});

test("admin list validation rejects non-string entries and oversized lists", () => {
  assert.equal(validateTextArray(["First step", "Second step"], 100), true);
  assert.equal(validateTextArray(["x".repeat(101)], 100), false);
  assert.equal(validateTextArray(["valid", 7], 100), false);
});
