import { z } from "zod";
import { getDbPool } from "@/lib/db";

export type PiIdentity = { uid: string; username: string };
export type PiPayment = {
  identifier?: string;
  id?: string;
  user_uid?: string;
  amount?: number;
  memo?: string;
  metadata?: Record<string, unknown>;
  network?: string;
  direction?: string;
  created_at?: string;
  status?: { developer_approved?: boolean; developer_completed?: boolean; transaction_verified?: boolean; cancelled?: boolean; user_cancelled?: boolean };
  transaction?: { txid?: string; verified?: boolean } | null;
};


export { getPiNetworkForRequest, hasPiApiKeyForNetwork, type PiNetwork } from "./pi-network";
import { getPiApiKeyForNetwork, type PiNetwork } from "./pi-network";

let premiumSchemaPromise: Promise<void> | null = null;

export async function ensurePremiumSchema() {
  if (!premiumSchemaPromise) {
    premiumSchemaPromise = (async () => {
      const pool = getDbPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.premium_payment_orders (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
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
          status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','COMPLETED','CANCELL...[truncated]