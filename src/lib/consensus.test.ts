import { describe, expect, it } from "vitest";
import { calculateConsensus } from "./consensus";

describe("calculateConsensus", () => {
  it("keeps a proof under review until three independent reviews exist", () => {
    const result = calculateConsensus([
      { reviewerId: "r1", decision: "CONFIRM" },
      { reviewerId: "r2", decision: "CONFIRM" },
    ]);
    expect(result.outcome).toBe("UNDER_REVIEW");
    expect(result.completedReviews).toBe(2);
  });

  it("verifies when at least two-thirds confirm", () => {
    const result = calculateConsensus([
      { reviewerId: "r1", decision: "CONFIRM" },
      { reviewerId: "r2", decision: "CONFIRM" },
      { reviewerId: "r3", decision: "REJECT" },
    ]);
    expect(result.outcome).toBe("VERIFIED");
    expect(result.policyVersion).toBe("1.0.0");
  });

  it("rejects when at least two-thirds reject", () => {
    const result = calculateConsensus([
      { reviewerId: "r1", decision: "REJECT" },
      { reviewerId: "r2", decision: "REJECT" },
      { reviewerId: "r3", decision: "CONFIRM" },
    ]);
    expect(result.outcome).toBe("REJECTED");
  });

  it("returns inconclusive when neither threshold is met", () => {
    const result = calculateConsensus([
      { reviewerId: "r1", decision: "CONFIRM" },
      { reviewerId: "r2", decision: "REJECT" },
      { reviewerId: "r3", decision: "INCONCLUSIVE" },
    ]);
    expect(result.outcome).toBe("INCONCLUSIVE");
  });

  it("rejects duplicate reviewer identities", () => {
    expect(() => calculateConsensus([
      { reviewerId: "same", decision: "CONFIRM" },
      { reviewerId: "same", decision: "REJECT" },
      { reviewerId: "other", decision: "CONFIRM" },
    ])).toThrow("A reviewer may submit only one decision per proof.");
  });
});
