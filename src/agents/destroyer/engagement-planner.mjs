import { validateDestroyerEngagementScope } from "./scope-validator.mjs";

const TASKS = Object.freeze({
  passive_recon: {
    title: "Passive reconnaissance",
    objective: "Review only supplied, approved public-surface information.",
    evidence: ["source URLs", "timestamps", "collection provenance"],
  },
  attack_surface_mapping: {
    title: "Attack-surface mapping",
    objective: "Map declared in-scope assets, exposed interfaces and trust boundaries.",
    evidence: ["asset inventory", "scope-to-asset mapping", "uncertainty notes"],
  },
  authentication_boundary_review: {
    title: "Authentication-boundary review",
    objective: "Assess the documented authentication flows and session boundaries.",
    evidence: ["flow diagrams", "test-account references", "observed outcomes"],
  },
  authorisation_boundary_review: {
    title: "Authorisation-boundary review",
    objective: "Assess role, tenant and object-level access controls within the approved test scope.",
    evidence: ["role matrix", "access-control test results", "denied/allowed decision records"],
  },
  input_validation_review: {
    title: "Input-validation review",
    objective: "Review input handling and validation behavior using bounded, non-destructive test cases.",
    evidence: ["test cases", "request/response metadata", "reproducibility notes"],
  },
  rate_limit_review: {
    title: "Rate-limit review",
    objective: "Assess configured abuse controls without exceeding the engagement limits.",
    evidence: ["approved request counts", "rate-limit responses", "stop-condition results"],
  },
  business_logic_review: {
    title: "Business-logic review",
    objective: "Review documented workflows for trust-boundary and authorization weaknesses.",
    evidence: ["workflow diagrams", "test-account actions", "impact analysis"],
  },
  controlled_exploit_validation: {
    title: "Controlled exploitability validation",
    objective: "Validate a documented finding only inside the declared isolated lab.",
    evidence: ["lab snapshot", "reproduction steps", "cleanup confirmation"],
  },
  evidence_capture: {
    title: "Evidence capture and closure",
    objective: "Preserve findings, limitations, cleanup status and independent-review requirements.",
    evidence: ["signed evidence manifest", "finding register", "cleanup record"],
  },
});

/**
 * Creates a non-executable offensive assessment plan for review.
 * It does not scan, probe, exploit, authenticate to or contact any target.
 */
export function createDestroyerAssessmentPlan(scope, now = Date.now()) {
  const validation = validateDestroyerEngagementScope(scope, now);
  if (!validation.valid) {
    return {
      status: "DENIED",
      identity: "THE DESTROYER — ANARCHIST LEGENDARY GRAND MASTER APEX PREDATOR CYBER WRAITH BLACK HAT GOD EVO GAMMA PRIME",
      specialistRemit: "ATTACK FORCE AND PENETRATION SPECIALIST ANARCHIST",
      reasons: validation.reasons,
      executionPermitted: false,
      tasks: [],
    };
  }

  return {
    status: "PROPOSED_NOT_AUTHORIZED",
    identity: "THE DESTROYER — ANARCHIST LEGENDARY GRAND MASTER APEX PREDATOR CYBER WRAITH BLACK HAT GOD EVO GAMMA PRIME",
    specialistRemit: "ATTACK FORCE AND PENETRATION SPECIALIST ANARCHIST",
    engagementId: scope.engagementId,
    environment: scope.environment,
    targets: [...scope.targets],
    operations: [...scope.operations],
    controls: structuredClone(scope.controls),
    authorization: {
      state: "PENDING_INDEPENDENT_VERIFICATION",
      reference: scope.authorizationReference,
      evidence: structuredClone(scope.authorizationEvidence),
      approvalReference: scope.approval.reference,
    },
    executionPermitted: false,
    tasks: scope.operations.map((operation, index) => ({
      sequence: index + 1,
      operation,
      ...TASKS[operation],
      execution: "NOT_EXECUTABLE",
      requiresHumanApproval: true,
    })),
  };
}
