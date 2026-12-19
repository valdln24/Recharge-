-- Packs de prospection supplémentaires : droit d'accès par compte.
-- Activation manuelle admin pour l'instant ; le paiement Stripe du
-- supplément écrira dans cette même table (source = 'stripe').
CREATE TABLE IF NOT EXISTS plume_packs (
  user_id TEXT PRIMARY KEY,
  pack TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  source TEXT NOT NULL DEFAULT 'admin',
  starts_at INTEGER NOT NULL,
  ends_at INTEGER,
  granted_by TEXT,
  updated_at INTEGER NOT NULL
);
