import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";

const schema = JSON.parse(readFileSync(new URL("../schemas/destroyer-engagement-scope.schema.json", import.meta.url), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: true, validateFormats: true });
const validate = ajv.compile(schema);

const scope = {
  engagementId: "ENG-2026-001",
  requestedBy: "project-owner",
  environment: "lab",
  authorizationReference: "signed-scope-of-work-001",
  authorizationEvidence: { source: "vault://engagements/001/scope.pdf", sha256: "a".repeat(64) },
  startsAt: "2026-12-01T11:00:00.000Z",
  expiresAt: "2026-12-02T11:00:00.000Z",
  targets: ["https://lab.example.test"],
  operations: ["passive_recon", "attack_surface_mapping", "controlled_exploit_validation", "evidence_capture"],
  controls: {
    maxRequestsPerMinute: 30,
    maxConcurrency: 2,
    emergencyStop: "Stop all activity and notify the engagement owner.",
    stopConditions: ["Unexpected service degradation", "Target outside allowlist"]
  },
  approval: { approver: "security-owner", reference: "approval-001" }
};

test("Destroyer engagement scope schema accepts a complete proposed envelope", () => {
  assert.equal(validate(scope), true, JSON.stringify(validate.errors));
});

test("Destroyer engagement scope schema rejects missing authorization evidence", () => {
  const invalid = structuredClone(scope);
  delete invalid.authorizationEvidence;
  assert.equal(validate(invalid), false);
});

test("Destroyer engagement scope schema rejects wildcard and non-HTTPS targets", () => {
  for (const target of ["https://*.example.test", "http://lab.example.test", "https://user:pass@example.test"]) {
    const invalid = structuredClone(scope);
    invalid.targets = [target];
    assert.equal(validate(invalid), false);
  }
});

test("Destroyer engagement scope schema rejects excess request rates and concurrency", () => {
  const invalid = structuredClone(scope);
  invalid.controls.maxRequestsPerMinute = 61;
  invalid.controls.maxConcurrency = 4;
  assert.equal(validate(invalid), false);
});

test("Destroyer scope schema enforces ISO-8601 date-time strings", () => {
  const invalidStart = structuredClone(scope);
  invalidStart.startsAt = "not-a-date";
  assert.equal(validate(invalidStart), false);
  const invalidExpiry = structuredClone(scope);
  invalidExpiry.expiresAt = "2026-12-02";
  assert.equal(validate(invalidExpiry), false);
});
