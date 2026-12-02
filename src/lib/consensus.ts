export const CONSENSUS_POLICY_VERSION = "1.0.0" as const;

export type ReviewDecision = "CONFIRM" | "REJECT" | "INCONCLUSIVE";
export type ProofOutcome = "UNDER_REVIEW" | "VERIFIED" | "REJECTED" | "INCONCLUSIVE";

export interface IndependentReview {
  reviewerId: string;
  decision: ReviewDecision;
}

export interface ConsensusResult {
  policyVersion: typeof CONSENSUS_POLICY_VERSION;
  outcome: ProofOutcome;
  requiredReviews: number;
  completedReviews: number;
  counts: Record<ReviewDecision, number>;
  confirmationRatio: number | null;
  rejectionRatio: number | null;
  reason: string;
}

const REQUIRED_REVIEWS = 3;
const DECISION_THRESHOLD = 2 / 3;

/**
 * Deterministic human-review consensus.
 * AI analysis is intentionally not an input to this function.
 * Each reviewer may contribute exactly one completed decision.
 */
export function calculateConsensus(reviews: IndependentReview[]): ConsensusResult {
  const counts: Record<ReviewDecision, number> = {
    CONFIRM: 0,
    REJECT: 0,
    INCONCLUSIVE: 0,
  };
  const reviewerIds = new Set<string>();

  for (const review of reviews) {
    if (!review || typeof review.reviewerId !== "string" || !review.reviewerId.trim()) {
      throw new Error("Every review must have a reviewer ID.");
    }
    if (!["CONFIRM", "REJECT", "INCONCLUSIVE"].includes(review.decision)) {
      throw new Error("Review decision is not supported.");
    }
    const reviewerId = review.reviewerId.trim();
    if (reviewerIds.has(reviewerId)) {
      throw new Error("A reviewer may submit only one decision per proof.");
    }
    reviewerIds.add(reviewerId);
    counts[review.decision] += 1;
  }

  const completedReviews = reviews.length;
  const confirmationRatio = completedReviews ? counts.CONFIRM / completedReviews : null;
  const rejectionRatio = completedReviews ? counts.REJECT / completedReviews : null;

  if (completedReviews < REQUIRED_REVIEWS) {
    return {
      policyVersion: CONSENSUS_POLICY_VERSION,
      outcome: "UNDER_REVIEW",
      requiredReviews: REQUIRED_REVIEWS,
      completedReviews,
      counts,
      confirmationRatio,
      rejectionRatio,
      reason: `At least ${REQUIRED_REVIEWS} independent reviews are required before an outcome can be issued.`,
    };
  }

  if (confirmationRatio !== null && confirmationRatio >= DECISION_THRESHOLD) {
    return {
      policyVersion: CONSENSUS_POLICY_VERSION,
      outcome: "VERIFIED",
      requiredReviews: REQUIRED_REVIEWS,
      completedReviews,
      counts,
      confirmationRatio,
      rejectionRatio,
      reason: "At least two-thirds of completed independent reviews confirmed the claim.",
    };
  }

  if (rejectionRatio !== null && rejectionRatio >= DECISION_THRESHOLD) {
    return {
      policyVersion: CONSENSUS_POLICY_VERSION,
      outcome: "REJECTED",
      requiredReviews: REQUIRED_REVIEWS,
      completedReviews,
      counts,
      confirmationRatio,
      rejectionRatio,
      reason: "At least two-thirds of completed independent reviews rejected the claim.",
    };
  }

  return {
    policyVersion: CONSENSUS_POLICY_VERSION,
    outcome: "INCONCLUSIVE",
    requiredReviews: REQUIRED_REVIEWS,
    completedReviews,
    counts,
    confirmationRatio,
    rejectionRatio,
    reason: "No decision reached the two-thirds threshold. The claim must not be presented as verified or rejected.",
  };
}
