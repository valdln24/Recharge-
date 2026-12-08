-- Codes privés (back-office) : un prix réservé à quelques personnes, jamais affiché publiquement. Centimes TTC ; NULL = pas d'offre sur cette période.
CREATE TABLE IF NOT EXISTS private_codes (code TEXT PRIMARY KEY, label TEXT, price_month INTEGER, price_year INTEGER, max_uses INTEGER, uses INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created_at INTEGER);
