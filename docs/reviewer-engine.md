# Reviewer assignment and review submissions

## Assignment

POST /api/reviews/assign requires the server-only `PROOFGRID_INTERNAL_API_KEY` in the `x-proofgrid-internal-key` header and a JSON body containing `proofId`.

The assignment service selects existing users other than the claim creator, prioritizing reputation and then account age. It does not invent reviewer identities. Assignments are unique per proof/reviewer and have a 48-hour due time. If fewer eligible users exist than the proof quorum, the proof remains under review with the available assignments; an operator may invoke assignment again after more users join.

Do not expose the internal key in browser code or public client requests. A trusted server-side worker or operator must call this endpoint.

## Review submission

POST /api/reviews/:assignmentId requires a Pi access token, a decision (CONFIRM, REJECT, or INCONCLUSIVE), a rationale, and optional IDs of AVAILABLE evidence belonging to the same proof. The server verifies the Pi identity against Pi's API and confirms that identity owns the assignment. Claim creators cannot review their own proof. The unique assignment submission constraint prevents duplicate votes.

After each review, the server recalculates consensus using the versioned deterministic policy. A VERIFIED outcome creates a Proof Record with a random passport code and hashes of available evidence. Rejected and inconclusive outcomes update the proof status but do not issue a verified passport.

## Important limitations

- The first release uses existing registered users as the reviewer pool; reviewer opt-in, workload limits, Sybil resistance, and reputation rewards are not implemented.
- Assignment invocation is a trusted server operation, not a public endpoint.
- No live Pi authentication or end-to-end review flow has been tested yet.
- Consensus is human-review based. AI analysis is not used to decide truth.
