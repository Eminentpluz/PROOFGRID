# Consensus policy

**Policy version:** 1.0.0  
**Authority:** Independent human reviews  
**AI authority:** None

## Initial staging rules

1. A proof remains `UNDER_REVIEW` until at least three distinct reviewers submit a completed decision.
2. Each reviewer may submit one decision per proof: `CONFIRM`, `REJECT`, or `INCONCLUSIVE`.
3. At least two-thirds of all completed reviews must confirm the claim for `VERIFIED`.
4. At least two-thirds of all completed reviews must reject the claim for `REJECTED`.
5. If neither threshold is reached, the result is `INCONCLUSIVE`.
6. Duplicate reviewer IDs and malformed decisions are rejected by the consensus function.
7. AI-generated quality or risk analysis is not accepted as a vote and cannot change the result.

## Important limitations

- This is a deterministic domain rule, not yet a production-grade Sybil-resistance mechanism.
- Reviewer eligibility, conflict-of-interest checks, assignment fairness, appeals, and dispute handling must be enforced by the service layer before production.
- The policy version must be stored with every issued result so historical outcomes remain interpretable.
- Changing thresholds requires a new policy version and must not silently recalculate already-issued records.

The initial thresholds are staging defaults and must be evaluated against abuse testing before mainnet use.
