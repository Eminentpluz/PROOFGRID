-- One-time, account-wide PROOFGRID Premium entitlement and Pi U2A payment ledger.
CREATE TABLE IF NOT EXISTS premium_payment_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pi_uid TEXT NOT NULL,
  product TEXT NOT NULL DEFAULT 'premium_lifetime' CHECK (product = 'premium_lifetime'),
  amount_pi NUMERIC(30, 12) NOT NULL CHECK (amount_pi > 0),
  network_fee_pi NUMERIC(30, 12) NOT NULL CHECK (network_fee_pi >= 0),
  total_pi NUMERIC(30, 12) NOT NULL CHECK (total_pi = amount_pi + network_fee_pi),
  pi_usd_price NUMERIC(20, 10) NOT NULL CHECK (pi_usd_price > 0),
  total_usd NUMERIC(20, 8) NOT NULL CHECK (total_usd <= 5.00),
  price_source TEXT NOT NULL DEFAULT 'coingecko:pi-network',
  price_updated_at TIMESTAMPTZ NOT NULL,
  quote_expires_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','COMPLETED','CANCELLED','FAILED')),
  pi_payment_id TEXT UNIQUE,
  txid TEXT UNIQUE,
  payment_network TEXT,
  payment_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_premium_orders_user_created ON premium_payment_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_premium_orders_status_expiry ON premium_payment_orders(status, expires_at);

CREATE TABLE IF NOT EXISTS premium_entitlements (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pi_uid TEXT NOT NULL UNIQUE,
  payment_order_id UUID NOT NULL UNIQUE REFERENCES premium_payment_orders(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
