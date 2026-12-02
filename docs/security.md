# Security and Privacy Model

## Identity and authorization
- Verify Pi credentials on the server using the official documented mechanism.
- Never authorize actions based only on a client-provided account ID.
- Apply least-privilege access checks to every proof, evidence object, review, dispute, and API key.
- Do not log access tokens, API keys, signed URLs, or raw sensitive evidence.

## Evidence handling
- Keep evidence objects private by default.
- Validate file size, content type, and actual file signature.
- Generate cryptographic hashes on the server.
- Use short-lived signed URLs and narrowly scoped upload/download permissions.
- Consider malware scanning and image metadata handling before public release.
- Preserve originals and revisions; do not silently overwrite evidence.

## Privacy
- Use coarse geographic scopes for public discovery.
- Do not expose a contributor's home address, exact location history, face, or other identifying information without a clear lawful basis and informed consent.
- Strip or restrict EXIF metadata in public derivatives while retaining only necessary integrity metadata in protected storage.
- Provide retention and deletion policies consistent with applicable law and platform rules.

## Consensus integrity
- Prevent self-review and obvious duplicate identities where feasible.
- Rate-limit submissions and review actions.
- Detect repeated collusion patterns, but treat risk flags as signals requiring review.
- Keep immutable review records and version the consensus policy.
- Allow inconclusive outcomes and appeals/disputes.

## API security
- Store API-key hashes, not raw keys.
- Display a newly generated key only once.
- Enforce scopes, quotas, rate limits, rotation, and revocation.
- Validate all inputs and use parameterized database access.
- Record security-relevant events in an audit log.

## Payments
- Never trust client-side payment success.
- Validate completion through the official Pi platform server-side flow.
- Make callbacks and state transitions idempotent.
- Do not store wallet secrets or private keys.

## Operational controls
- Keep secrets in environment variables or a managed secret store.
- Commit an `.env.example` with placeholder names only.
- Require HTTPS in production.
- Add dependency scanning, automated tests, and backups before launch.
