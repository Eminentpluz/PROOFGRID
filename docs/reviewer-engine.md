# Reviewer assignment and review submissions

## Assignment

Reviewer assignment is attempted automatically inside the authenticated proof-submission transaction. The server selects existing users other than the claim creator, prioritizing reputation and then account age. Assignments are unique per proof/reviewer and have a 48-hour due time.

If no eligible independent reviewers exist when a claim is submitted, the claim remains PENDING. No reviewer identities are fabricated. A later assignment retry/queue worker is a follow-up capability; it is not currently implemented.

## Review submission

POST /api/reviews/:assignmentId requires a Pi access token, a decision (CONFIRM, REJECT, or INCONCLUSIVE), a rationale, and optional IDs of AVAILABLE evidence belonging to the same proof. The server verifies the Pi identity against Pi's API and confirms that identity owns the assignment. Claim creators cannot review their own proof. The unique assignment submission constraint prevents duplicate votes.

After each review, the server recalculates consensus using the versioned deterministic policy. A VERIFIED outcome creates a Proof Record with a random passport code and hashes of available evidence. Rejected and inconclusive outcomes update the proof status but do not issue a verified passport.

## Important limitations

- The first release uses existing registered users as the reviewer pool; reviewer opt-in, workload limits, Sybil resistance, and reputation rewards are not implemented.
- Assignment is attempted once when a proof is submitted. A retry/queue mechanism for claims that initially have no eligible reviewers remains to be built.
- No live Pi authentication or end-to-end review flow has been tested yet.
- Consensus is human-review based. AI analysis is not used to decide truth.
