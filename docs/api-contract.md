# PROOFGRID API Contract (Draft)

Base path: `/api/v1`

This is a proposed contract, not a claim that these endpoints are implemented. All request and response schemas must be validated server-side. Authenticated routes require verified server-side Pi identity or a documented developer API credential, depending on the route.

## Proof requests

### POST /proofs
Create a proof request.

Draft fields:
- `title`
- `description`
- `category`
- `scope` (coarse public area; avoid precise private addresses)
- `evidence_requirements`
- `reviewer_quorum`
- `deadline_at`
- `expires_at`

### GET /proofs
Explore proof requests. Support category, coarse location, status, and pagination filters.

### GET /proofs/{proofId}
Retrieve request details and current lifecycle state.

## Evidence

### POST /proofs/{proofId}/evidence
Create an upload intent or submit evidence metadata. The server must authorize the contributor, validate content type/size, and compute the authoritative content hash.

### GET /proofs/{proofId}/evidence
Return only evidence metadata the caller is authorized to see. Never expose private object-storage URLs as permanent public links.

## Verification

### GET /verifications/assigned
List review assignments for the authenticated reviewer.

### POST /verifications/{assignmentId}/submit
Submit a structured assessment. Enforce assignment ownership, deadline, one active submission per assignment, and conflict-of-interest checks.

## Disputes and passports

### POST /proofs/{proofId}/disputes
Open a dispute with a reason and supporting evidence references.

### GET /passports/{passportId}
Retrieve a public Proof Passport, including status, scope, policy version, timestamps, evidence hashes, and expiry.

### GET /passports/{passportId}/integrity
Return integrity-check information for the passport and its referenced evidence hashes. This endpoint does not claim that the underlying real-world statement is true beyond the published review process.

## Network and developer usage

### GET /network/stats
Return only metrics calculated from actual persisted records. Do not serve fabricated demo counts as production network statistics.

### GET /developers/usage
Return usage for the authenticated API key owner.

### POST /developers/api-keys
Create an API key. Show the raw key only once; store only a strong hash.

## Payments

A future Pi payment route must follow the current official Pi payment lifecycle and server-side completion validation. Do not implement a generic payment endpoint until the required official SDK/API flow is confirmed. Payment callbacks must be authenticated, idempotent, and reconciled server-side.

## Common outcome states

- `PENDING`
- `UNDER_REVIEW`
- `VERIFIED`
- `REJECTED`
- `INCONCLUSIVE`
- `DISPUTED`
- `EXPIRED`
- `REVOKED`

## Error envelope (proposed)

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request could not be processed.",
    "request_id": "server-generated-id"
  }
}
```

Avoid returning private evidence details, internal risk heuristics, secrets, or reviewer personal information in public API responses.
