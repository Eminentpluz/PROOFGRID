# PROOFGRID System Architecture

## 1. Architecture approach

Start as a modular monolith. Keep domain boundaries explicit so modules can be separated later if real scale or operational needs justify it. Do not begin with microservices.

### High-level flow

```text
Pi Browser / Web Client
        |
        v
Next.js application and API
        |
        +-- Pi identity adapter
        +-- Proof request service
        +-- Evidence service ----> Private object storage
        +-- AI evidence intelligence
        +-- Verification and consensus engine
        +-- Proof Passport publisher
        +-- Developer API and API-key service
        +-- Pi payment adapter (only documented platform flow)
        |
        v
PostgreSQL
        |
        +-- Optional background queue for AI jobs, expiry, notifications
```

## 2. Domain modules

### Identity
- Authenticate with the official Pi SDK where supported.
- Verify credentials and access tokens on the server using the official Pi platform flow.
- Map the verified Pi identity to an internal user record.
- Never trust a client-supplied user ID as proof of identity.

### Proof requests
A request defines one testable claim, category, geographic scope, evidence rules, reviewer requirements, deadline, and expiry policy. Reject vague claims that cannot be independently assessed.

### Evidence
- Accept only allowed file types and enforce size limits.
- Store original files in private object storage, not a public web directory.
- Record server receipt time, content hash, submitter, and request association.
- Use short-lived signed URLs for authorized access.
- Preserve revisions and never silently replace evidence.

### AI evidence intelligence
AI may flag low quality, relevance problems, likely duplicates, inconsistencies, and suspicious patterns. Store model/version and explanation metadata. AI output is advisory and must not independently verify or reject a claim.

### Verification and consensus
- Assign independent eligible reviewers.
- Prevent self-review and enforce conflict-of-interest rules.
- Record each review as an immutable submission.
- Apply a published policy with minimum quorum and disagreement handling.
- Return INCONCLUSIVE or DISPUTED when evidence is insufficient or reviewers materially disagree.
- Keep the policy version used for every decision.

### Proof Passport
A passport is a versioned public-facing record containing claim scope, outcome, timestamps, methodology version, reviewer count, evidence hashes, expiry, and revision/revocation references. Do not publish private source files or precise sensitive locations by default.

### Developer API
Expose documented, versioned read endpoints for passports and integrity checks. Protect write operations, API-key management, and usage endpoints. Hash API keys at rest and enforce quotas.

### Pi platform adapter
Keep Pi SDK, authentication, and any payment integration behind an adapter. Follow current official Pi documentation. Do not invent unsupported smart-contract, hosting, or payment capabilities.

## 3. Initial deployment shape

- Next.js web application and server routes.
- Managed PostgreSQL.
- Private S3-compatible object storage.
- Optional Redis/BullMQ worker when asynchronous workload justifies it.
- Centralized structured logs and error monitoring.

The exact hosting provider and Pi publishing path must be confirmed against current official Pi developer documentation before deployment. Pi app discovery/publishing and general-purpose backend compute hosting are separate concerns.

## 4. Reliability and integrity

- Use database transactions for consensus finalization and payment state transitions.
- Make submission and payment endpoints idempotent.
- Use unique constraints to prevent duplicate assignments and repeated processing.
- Record append-only audit events for sensitive state changes.
- Hash evidence bytes server-side after upload.
- Store algorithm and policy versions alongside generated outcomes.
- Make expiry and revocation explicit state transitions.

## 5. MVP build order

1. Project scaffold, environment validation, CI, and tests.
2. Pi authentication adapter and internal user model.
3. Proof request creation and discovery.
4. Private evidence upload and hashing.
5. Reviewer assignment and review submission.
6. Consensus policy and dispute workflow.
7. Proof Passport and public verification endpoints.
8. Developer API keys, quotas, and documentation.
9. AI advisory analysis.
10. Pi payment integration only if required and fully supported by official docs.
