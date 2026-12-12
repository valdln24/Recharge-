-- Recommandation à 25 % (12/12/2026)
CREATE TABLE IF NOT EXISTS gains (
  id TEXT PRIMARY KEY,
  beneficiaire_id TEXT NOT NULL,
  personne_recommandee_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  part INTEGER NOT NULL DEFAULT 0,
  charge_id TEXT,
  montant INTEGER NOT NULL,
  statut TEXT NOT NULL DEFAULT 'en_attente',
  available_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  pending_since INTEGER,
  applied_invoice TEXT,
  note TEXT,
  UNIQUE (invoice_id, part)
);
CREATE INDEX IF NOT EXISTS gains_benef ON gains (beneficiaire_id, statut);
CREATE INDEX IF NOT EXISTS gains_charge ON gains (charge_id);
ALTER TABLE users ADD COLUMN rec_by TEXT;
ALTER TABLE users ADD COLUMN card_fp TEXT;
ALTER TABLE users ADD COLUMN iban_enc TEXT;
ALTER TABLE users ADD COLUMN iban_last4 TEXT;
ALTER TABLE users ADD COLUMN iban_name TEXT;
ALTER TABLE users ADD COLUMN team_request_at INTEGER;
UPDATE users SET rec_by = referred_by WHERE rec_by IS NULL AND referred_by IS NOT NULL AND referred_by != id;
