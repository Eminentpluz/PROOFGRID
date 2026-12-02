# PROOFGRID

**Decentralized real-world verification infrastructure on Pi Network.**

PROOFGRID turns real-world observations into independently reviewed, reusable digital proofs. Pioneers submit claims and supporting evidence; independent reviewers assess them; an auditable consensus process produces a versioned Proof Passport that applications can verify through an API.

> AI assists with evidence quality and risk signals. It does not decide what is true.

## Network target

**Staging (Pi Testnet, Test Pi).** This repository is configured for testnet development. Test Pi has no monetary value. The Pi Developer Portal network choice is permanent; a separate app registration is required for Mainnet.

## Current application foundation

- Next.js App Router + TypeScript
- Mobile-first PROOFGRID dashboard
- Pi SDK v2 script initialization in sandbox mode by default
- Server-side Pi access-token verification against the Platform API
- Pi Sandbox-compatible frame ancestor and connect-src policy
- No fabricated network metrics or proof records

## Run locally

1. Install Node.js 20.9+.
2. Copy `.env.example` to `.env.local`.
3. Install dependencies with `npm install`.
4. Start with `npm run dev`.
5. Open `http://localhost:3000`.

The Pi Sandbox requires a development URL configured in the Pi Developer Portal and a locally running app. Do not point the Sandbox development URL at a public deployment.

## Pi configuration

- `NEXT_PUBLIC_PI_NETWORK=testnet`
- `NEXT_PUBLIC_PI_SANDBOX=true`

The app must be registered as **Staging (Testnet)** in Pi Developers. The frontend SDK starts authentication; the backend verifies the returned access token with Pi. Never trust client-supplied username or UID as authentication.

## Product principles

- Independent peer review and auditable outcomes
- Evidence provenance, timestamps, hashes, and revision history
- Honest states: pending, under review, verified, rejected, inconclusive, disputed, expired, revoked
- Privacy by design
- Reusable Proof Passports and a developer API
- AI is advisory, never the final truth authority

## Not implemented yet

Evidence upload/storage, reviewer assignment, consensus engine, Proof Passport issuance, persistence, API keys, dispute handling, rewards, and Pi payments are not implemented. Dashboard metrics intentionally show unavailable values until real data exists.

## Pi documentation

- [Pi Developer onboarding](https://developers.minepi.com/agents.md)
- [Pi Sandbox](https://developers.minepi.com/docs/build-first-app/Sandbox)
- [Pi authentication](https://developers.minepi.com/docs/authenticate-user/Authentication)
- [Pi app registration](https://developers.minepi.com/docs/build-first-app/RegisterApp)

Never commit `.env.local`, Pi API keys, wallet seeds, or access tokens.
