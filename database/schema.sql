-- PROOFGRID initial PostgreSQL schema (design baseline; not yet applied to a database)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE proof_status AS ENUM (
  'PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED',
  'INCONCLUSIVE', 'DISPUTED', 'EXPIRED', 'REVOKED'
);

CREATE TYPE evidence_status AS ENUM ('UPLOADING', 'AVAILABLE', 'QUARANTINED', 'REJECTED');
CREATE TYPE review_decision AS ENUM ('CONFIRM', 'REJECT', 'INCONCLUSIVE');
CREATE TYPE assignment_status AS ENUM ('ASSIGNED', 'SUBMITTED', 'EXPIRED', 'CANCELLED');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pi_uid TEXT UNIQUE NOT NULL,
  display_name TEXT,
  reputation_score NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (reputation_score >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE proof_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 5 AND 160),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 20 AND 5000),
  category TEXT NOT NULL,
  scope JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_notes TEXT NOT NULL CHECK (length(evidence_notes) BETWEEN 10 AND 1500),
  reviewer_quorum SMALLINT NOT NULL DEFAULT 3 CHECK (reviewer_quorum BETWEEN 2 AND 15),
  status proof_status NOT NULL DEFAULT 'PENDING',
  deadline_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proof_request_id UUID NOT NULL REFERENCES proof_requests(id),
  contributor_id UUID NOT NULL REFERENCES users(id),
  storage_key TEXT NOT NULL UNIQUE,
  content_sha256 CHAR(64) NOT NULL,
  media_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL CHECK (byte_size > 0),
  captured_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status evidence_status NOT NULL DEFAULT 'UPLOADING',
  revision_of UUID REFERENCES evidence(id),
  UNIQUE (proof_request_id, contributor_id, content_sha256)
);

CREATE TABLE verification_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proof_request_id UUID NOT NULL REFERENCES proof_requests(id),
  reviewer_id UUID NOT NULL REFERENCES users(id),
  status assignment_status NOT NULL DEFAULT 'ASSIGNED',
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at TIMESTAMPTZ,
  UNIQUE (proof_request_id, reviewer_id)
);

CREATE TABLE verification_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL UNIQUE REFERENCES verification_assignments(id),
  decision review_decision NOT NULL,
  rationale TEXT NOT NULL CHECK (length(rationale) BETWEEN 10 AND 3000),
  evidence_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  policy_version TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ai_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id UUID NOT NULL REFERENCES evidence(id),
  provider TEXT NOT NULL,
  model_version TEXT NOT NULL,
  analysis_type TEXT NOT NULL,
  signals JSONB NOT NULL DEFAULT '{}'::jsonb,
  advisory_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE proof_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proof_request_id UUID NOT NULL UNIQUE REFERENCES proof_requests(id),
  passport_code TEXT NOT NULL UNIQUE,
  status proof_status NOT NULL,
  policy_version TEXT NOT NULL,
  outcome_summary TEXT NOT NULL,
  reviewer_count SMALLINT NOT NULL DEFAULT 0 CHECK (reviewer_count >= 0),
  evidence_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
  issued_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE proof_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proof_record_id UUID NOT NULL REFERENCES proof_records(id),
  revision_number INTEGER NOT NULL CHECK (revision_number > 0),
  snapshot JSONB NOT NULL,
  snapshot_sha256 CHAR(64) NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (proof_record_id, revision_number)
);

CREATE TABLE disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proof_request_id UUID NOT NULL REFERENCES proof_requests(id),
  opened_by UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 3000),
  supporting_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  resolution TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reputation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  event_type TEXT NOT NULL,
  points_delta NUMERIC(8,2) NOT NULL,
  reference_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reward_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  proof_request_id UUID REFERENCES proof_requests(id),
  amount_atomic TEXT NOT NULL,
  currency TEXT NOT NULL,
  platform_reference TEXT UNIQUE,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id),
  label TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL DEFAULT ARRAY['passports:read'],
  last_used_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE api_usage (
  id BIGSERIAL PRIMARY KEY,
  api_key_id UUID NOT NULL REFERENCES api_keys(id),
  route TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  request_id TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_proof_requests_status_created ON proof_requests(status, created_at DESC);
CREATE INDEX idx_proof_requests_category ON proof_requests(category);
CREATE INDEX idx_evidence_request_received ON evidence(proof_request_id, received_at DESC);
CREATE INDEX idx_assignments_reviewer_status ON verification_assignments(reviewer_id, status);
CREATE INDEX idx_submissions_submitted_at ON verification_submissions(submitted_at DESC);
CREATE INDEX idx_passports_status_issued ON proof_records(status, issued_at DESC);
CREATE INDEX idx_api_usage_key_time ON api_usage(api_key_id, occurred_at DESC);

-- Administrative access and reviewer opt-in (also maintained as migration 002).
CREATE TABLE reviewer_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  opted_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pi_uid TEXT NOT NULL UNIQUE,
  display_name TEXT,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'MODERATOR')),
  created_by_pi_uid TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE admin_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_pi_uid TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reviewer_profiles_enabled ON reviewer_profiles(enabled, opted_in_at);
CREATE INDEX idx_admin_audit_logs_created ON admin_audit_logs(created_at DESC);
