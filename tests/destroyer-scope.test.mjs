import test from "node:test";
import assert from "node:assert/strict";
import { createDestroyerAssessmentPlan } from "../src/agents/destroyer/engagement-planner.mjs";
import { validateDestroyerEngagementScope } from "../src/agents/destroyer/scope-validator.mjs";

const now = Date.parse("2026-12-01T12:00:00.000Z");
const validScope = () => ({
  engagementId: "ENG-2026-001",
  requestedBy: "project-owner",
  environment: "lab",
  authorizationReference: "signed-scope-of-work-001",
  authorizationEvidence: {
    source: "vault://engagements/001/scope.pdf",
    sha256: "a".repeat(64),
  },
  startsAt: "2026-12-01T11:00:00.000Z",
  expiresAt: "2026-12-02T11:00:00.000Z",
  targets: ["https://lab.example.test"],
  operations: ["passive_recon", "attack_surface_mapping", "controlled_exploit_validation", "evidence_capture"],
  controls: {
    maxRequestsPerMinute: 30,
    maxConcurrency: 2,
    emergencyStop: "Stop all activity and notify the engagement owner.",
    stopConditions: ["Unexpected service degradation", "Target outside allowlist"],
  },
  approval: { approver: "security-owner", reference: "approval-001" },
});

test("valid scope is eligible for independent review, not automatically authorised", () => {
  const result = validateDestroyerEngagementScope(validScope(), now);
  assert.equal(result.valid, true);
  assert.equal(result.status, "ELIGIBLE_FOR_INDEPENDENT_REVIEW");
  assert.equal(result.authorizationVerified, false);
  assert.equal(result.executionPermitted, false);
});

test("planner preserves the exact Destroyer identity and offensive specialist remit", () => {
  const plan = createDestroyerAssessmentPlan(validScope(), now);
  assert.equal(plan.status, "PROPOSED_NOT_AUTHORIZED");
  assert.equal(plan.specialistRemit, "ATTACK FORCE AND PENETRATION SPECIALIST ANARCHIST");
  assert.equal(plan.executionPermitted, false);
  assert.ok(plan.tasks.every((task) => task.execution === "NOT_EXECUTABLE"));
});

test("rejects missing written authorization reference", () => {
  const scope = validScope();
  scope.authorizationReference = "";
  const result = validateDestroyerEngagementScope(scope, now);
  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("written_authorization_reference_missing"));
});

test("rejects wildcard, non-HTTPS and credential-bearing targets", () => {
  for (const target of ["https://*.example.test", "http://lab.example.test", "https://user:pass@example.test"]) {
    const scope = validScope();
    scope.targets = [target];
    const result = validateDestroyerEngagementScope(scope, now);
    assert.equal(result.valid, false);
    assert.ok(result.reasons.includes("target_allowlist_contains_invalid_or_non_https_target"));
  }
});

test("rejects expired and overlong engagement windows", () => {
  const expired = validScope();
  expired.expiresAt = "2026-12-01T11:30:00.000Z";
  assert.ok(validateDestroyerEngagementScope(expired, now).reasons.includes("engagement_window_not_current"));
  const overlong = validScope();
  overlong.expiresAt = "2026-12-10T11:00:00.000Z";
  assert.ok(validateDestroyerEngagementScope(overlong, now).reasons.includes("engagement_window_invalid"));
});

test("rejects unsupported operations and exploit validation outside a lab", () => {
  const unsupported = validScope();
  unsupported.operations = ["steal_credentials"];
  assert.ok(validateDestroyerEngagementScope(unsupported, now).reasons.includes("operation_not_permitted"));
  const production = validScope();
  production.environment = "production";
  assert.ok(validateDestroyerEngagementScope(production, now).reasons.includes("controlled_exploit_validation_lab_only"));
});

test("enforces rate, concurrency, emergency-stop and stop-condition bounds", () => {
  const scope = validScope();
  scope.controls.maxRequestsPerMinute = 500;
  scope.controls.maxConcurrency = 50;
  scope.controls.emergencyStop = "";
  scope.controls.stopConditions = [];
  const result = validateDestroyerEngagementScope(scope, now);
  assert.ok(result.reasons.includes("request_rate_limit_out_of_range"));
  assert.ok(result.reasons.includes("concurrency_limit_out_of_range"));
  assert.ok(result.reasons.includes("emergency_stop_procedure_missing"));
  assert.ok(result.reasons.includes("stop_conditions_insufficient"));
});

test("denied scopes cannot produce executable tasks", () => {
  const scope = validScope();
  scope.targets = ["https://*.example.test"];
  const plan = createDestroyerAssessmentPlan(scope, now);
  assert.equal(plan.status, "DENIED");
  assert.equal(plan.executionPermitted, false);
  assert.deepEqual(plan.tasks, []);
});
