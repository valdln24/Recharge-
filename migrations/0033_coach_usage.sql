-- Consommation du coach IA, par personne et par mois (coût estimé en micro-dollars, facture Anthropic)
CREATE TABLE IF NOT EXISTS coach_usage (user_id INTEGER NOT NULL, month TEXT NOT NULL, questions INTEGER NOT NULL DEFAULT 0, searches INTEGER NOT NULL DEFAULT 0, captures INTEGER NOT NULL DEFAULT 0, eco INTEGER NOT NULL DEFAULT 0, cost_u INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, month));
-- Réglages du back-office (clé / valeur)
CREATE TABLE IF NOT EXISTS app_settings (k TEXT PRIMARY KEY, v TEXT);
