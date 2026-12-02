# PROOFGRID

**Decentralized real-world verification infrastructure on Pi Network.**

PROOFGRID turns real-world observations into independently reviewed, reusable digital proofs. Pioneers submit claims and supporting evidence; independent reviewers assess them; an auditable consensus process produces a versioned Proof Passport that applications can verify through an API.

> AI assists with evidence quality and risk signals. It does not decide what is true.

## Network target

**Staging (Pi Testnet, Test Pi).** This repository is configured for testnet development. Test Pi has no monetary value. The Pi Developer Portal network choice is permanent; a separate app registration is required for Mainnet.

## Current implementation

- Next.js App Router + TypeScript
- Mobile-first PROOFGRID dashboard and proof submission page
- Pi SDK v2 initialization in sandbox mode by default
- Server-side Pi access-token verification against the Pi Platform API
- PostgreSQL connection pool and Pi-authenticated proof-request persistence endpoint
- Versioned deterministic human-review consensus function with unit tests
- CI workflow for unit tests, type checking, lint, and production build
- No fabricated network metrics or proof records

## Configure the database

1. Provision a PostgreSQL database.
2. Set `DATABASE_URL` in the server environment. Set `DATABASE_SSL=true` only if the provider requires TLS.
3. Apply the baseline schema once:

   ```bash
   psql "$DATABASE_URL" -f database/schema.sql
   ```

4. Never expose `DATABASE_URL` to client-side code.

The schema is a baseline and has not been applied or verified against a live database in this repository yet. Back up the database before applying future schema changes.

## Run locally

1. Install Node.js 20.9+.
2. Copy `.env.example` to `.env.local`.
3. Configure `DATABASE_URL` and the Pi Sandbox settings.
4. Install dependencies with `npm install`.
5. Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.
6. Start with `npm run dev` and open `http://localhost:3000`.

The Pi Sandbox requires a development URL configured in the Pi Developer Portal and a locally running app. Do not point the Sandbox development URL at a public deployment.

## Pi configuration

- `NEXT_PUBLIC_PI_NETWORK=testnet`
- `NEXT_PUBLIC_PI_SANDBOX=true`

The app must be registered as **Staging (Testnet)** in Pi Developers. The frontend SDK starts authentication; the backend verifies the returned access token with Pi. Never trust client-supplied username or UID as authentication.

## Proof submission status

The initial submission form collects a claim, category, location, observation time, and evidence notes. The API verifies the Pi access token server-side, upserts the Pioneer identity, and saves a `PENDING` proof request in PostgreSQL.

**Important:** the current form records evidence notes only. Binary photo/video upload, private object storage, reviewer assignment, and end-to-end proof processing are not enabled yet. The API returns a clear configuration error when the database is unavailable; it does not silently pretend a claim was saved.

## Consensus policy

Policy `1.0.0` requires at least three distinct human reviewers. A two-thirds confirmation ratio yields `VERIFIED`; a two-thirds rejection ratio yields `REJECTED`; otherwise the result is `INCONCLUSIVE`. AI analysis is not a vote. See [docs/consensus-policy.md](docs/consensus-policy.md).

The consensus function is a domain rule, not production-grade Sybil resistance. Reviewer eligibility, conflict checks, fair assignment, dispute handling, and abuse controls are still required.

## Product principles

- Independent peer review and auditable outcomes
- Evidence provenance, timestamps, hashes, and revision history
- Honest states: pending, under review, verified, rejected, inconclusive, disputed, expired, revoked
- Privacy by design
- Reusable Proof Passports and a developer API
- AI is advisory, never the final truth authority

## Not implemented yet

Secure evidence file upload/storage, reviewer assignment, reviewer submission APIs, automatic consensus orchestration, Proof Passport issuance, API keys, dispute handling, rewards, and Pi payments. Dashboard metrics intentionally show unavailable values until real data exists.

## Pi documentation

- [Pi Developer onboarding](https://developers.minepi.com/agents.md)
- [Pi Sandbox](https://developers.minepi.com/docs/build-first-app/Sandbox)
- [Pi authentication](https://developers.minepi.com/docs/authenticate-user/Authentication)
- [Pi app registration](https://developers.minepi.com/docs/build-first-app/RegisterApp)

Never commit `.env.local`, Pi API keys, wallet seeds, or access tokens.
