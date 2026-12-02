# PROOFGRID

**Decentralized real-world verification infrastructure on Pi Network.**

PROOFGRID turns real-world observations into independently reviewed, reusable digital proofs. Pioneers submit claims and supporting evidence; independent reviewers assess them; an auditable consensus process produces a versioned Proof Passport that applications can verify through an API.

> AI assists with evidence quality and risk signals. It does not decide what is true.

## Product principles

- **Peer-to-peer verification:** independent people review real-world claims.
- **Evidence-first:** preserve provenance, timestamps, hashes, and revision history.
- **Honest outcomes:** proofs may be verified, rejected, inconclusive, disputed, expired, or revoked.
- **Privacy by design:** do not expose precise private locations or sensitive evidence by default.
- **Reusable infrastructure:** developers can retrieve and validate Proof Passports.
- **Pi-native access:** integrate Pi authentication and platform capabilities through official Pi developer documentation.

## Example proof categories

- Road flooding and infrastructure conditions
- Power outages and service availability
- Fuel or essential-goods availability
- Business operating status
- Product availability and authenticity
- Construction and public-project progress

These are examples, not pre-verified facts. Every proof must include its scope, evidence requirements, review method, and expiry policy.

## Planned technology

- Next.js + TypeScript
- PostgreSQL + Prisma
- Pi SDK and server-side Pi credential validation
- Private object storage for evidence
- Zod validation and automated tests
- Optional background queue for AI analysis and notifications

Hosting will follow the supported Pi deployment route once confirmed against current official Pi documentation. PostgreSQL remains the planned primary database.

## Core workflow

1. A Pioneer creates a proof request with a clear claim, scope, evidence requirements, and expiry.
2. Contributors submit evidence. The server records timestamps and cryptographic hashes.
3. AI produces advisory quality and risk signals, never a final verdict.
4. Independent reviewers submit assessments.
5. The consensus engine determines an outcome or escalates disagreement.
6. A versioned Proof Passport is published with its methodology, status, evidence hashes, and validity period.
7. Developers retrieve and validate the passport through the API.

## Initial status

This repository is the project foundation. The production application, Pi authentication, evidence storage, consensus engine, API, and deployment are not yet implemented. No live network statistics or verification outcomes are fabricated.

## Documentation

- [Architecture](docs/architecture.md)
- [API contract](docs/api-contract.md)
- [Database schema](database/schema.sql)
- [Security model](docs/security.md)

## Development

The application workspace will be added after the official Pi onboarding and hosting requirements are confirmed. Do not add secrets to Git. Use environment variables and keep local environment files out of version control.

## License

TBD.