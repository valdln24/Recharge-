-- Grille du 12/12/2026 : prix fondateur Équipe pour les 20 premières équipes, 1er mois à 1 €
ALTER TABLE teams ADD COLUMN founder INTEGER DEFAULT 0;
UPDATE teams SET founder = 1 WHERE id IN (SELECT id FROM teams WHERE merged_into IS NULL ORDER BY created_at LIMIT 20);
ALTER TABLE users ADD COLUMN trial_fee_at INTEGER;
