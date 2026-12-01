const ALLOWED_OPERATIONS = Object.freeze([
  "passive_recon",
  "attack_surface_mapping",
  "authentication_boundary_review",
  "authorisation_boundary_review",
  "input_validation_review",
  "rate_limit_review",
  "business_logic_review",
  "controlled_exploit_validation",
  "evidence_capture",
]);

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,95}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validTarget(value) {
  if (typeof value !== "string" || value.length > 512) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !url.hostname.includes("*");
  } catch {
    return false;
  }
}

/**
 * Validates a proposed engagement envelope. This is a deterministic schema
 * and safety-boundary check, not proof that the referenced permission is real.
 * It never performs network requests or executes a test.
 */
export function validateDestroyerEngagementScope(scope, now = Date.now()) {
  const reasons = [];
  if (!isRecord(scope)) {
    return { valid: false, status: "DENIED", reasons: ["scope_must_be_an_object"] };
  }

  if (typeof scope.engagementId !== "string" || !ID_PATTERN.test(scope.engagementId)) {
    reasons.push("engagement_id_invalid");
  }
  if (typeof scope.requestedBy !== "string" || !scope.requestedBy.trim()) {
    reasons.push("requester_missing");
  }
  if (typeof scope.environment !== "string" || !["lab", "staging", "production"].includes(scope.environment)) {
    reasons.push("environment_invalid");
  }
  if (typeof scope.authorizationReference !== "string" || !scope.authorizationReference.trim()) {
    reasons.push("written_authorization_reference_missing");
  }
  if (!isRecord(scope.authorizationEvidence) ||
      typeof scope.authorizationEvidence.source !== "string" ||
      !scope.authorizationEvidence.source.trim() ||
      typeof scope.authorizationEvidence.sha256 !== "string" ||
      !SHA256_PATTERN.test(scope.authorizationEvidence.sha256)) {
    reasons.push("authorization_evidence_reference_invalid");
  }

  const startsAt = Date.parse(scope.startsAt);
  const expiresAt = Date.parse(scope.expiresAt);
  if (!Number.isFinite(startsAt) || !Number.isFinite(expiresAt) ||
      expiresAt <= startsAt || expiresAt - startsAt > 7 * 24 * 60 * 60 * 1000) {
    reasons.push("engagement_window_invalid");
  } else if (now < startsAt || now >= expiresAt) {
    reasons.push("engagement_window_not_current");
  }

  if (!Array.isArray(scope.targets) || scope.targets.length < 1 || scope.targets.length > 20) {
    reasons.push("target_count_out_of_range");
  } else {
    const normalized = scope.targets.map((target) => typeof target === "string" ? target.trim() : target);
    if (normalized.some((target) => !validTarget(target))) reasons.push("target_allowlist_contains_invalid_or_non_https_target");
    if (new Set(normalized).size !== normalized.length) reasons.push("target_allowlist_contains_duplicates");
  }

  if (!Array.isArray(scope.operations) || scope.operations.length < 1) {
    reasons.push("operations_missing");
  } else {
    if (new Set(scope.operations).size !== scope.operations.length) reasons.push("operations_duplicated");
    if (scope.operations.some((operation) => !ALLOWED_OPERATIONS.includes(operation))) {
      reasons.push("operation_not_permitted");
    }
    if (scope.operations.includes("controlled_exploit_validation") && scope.environment !== "lab") {
      reasons.push("controlled_exploit_validation_lab_only");
    }
  }

  if (!isRecord(scope.controls)) {
    reasons.push("engagement_controls_missing");
  } else {
    if (!Number.isInteger(scope.controls.maxRequestsPerMinute) ||
        scope.controls.maxRequestsPerMinute < 1 ||
        scope.controls.maxRequestsPerMinute > 60) {
      reasons.push("request_rate_limit_out_of_range");
    }
    if (!Number.isInteger(scope.controls.maxConcurrency) ||
        scope.controls.maxConcurrency < 1 ||
        scope.controls.maxConcurrency > 3) {
      reasons.push("concurrency_limit_out_of_range");
    }
    if (typeof scope.controls.emergencyStop !== "string" || !scope.controls.emergencyStop.trim()) {
      reasons.push("emergency_stop_procedure_missing");
    }
    if (!Array.isArray(scope.controls.stopConditions) || scope.controls.stopConditions.length < 2) {
      reasons.push("stop_conditions_insufficient");
    }
  }

  if (!isRecord(scope.approval) ||
      typeof scope.approval.approver !== "string" ||
      !scope.approval.approver.trim() ||
      typeof scope.approval.reference !== "string" ||
      !scope.approval.reference.trim()) {
    reasons.push("approval_record_missing");
  }

  const valid = reasons.length === 0;
  return {
    valid,
    status: valid ? "ELIGIBLE_FOR_INDEPENDENT_REVIEW" : "DENIED",
    reasons,
    authorizationVerified: false,
    executionPermitted: false,
  };
}

export const DESTROYER_ALLOWED_OPERATIONS = ALLOWED_OPERATIONS;
