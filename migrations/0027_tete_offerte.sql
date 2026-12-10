-- Tête de réseau offerte (10/12/2026) : dès 5 personnes qui paient dans son équipe, l'abonnement de la tête de réseau est offert.
-- lead_free : 0 = non, 1 = prélèvements suspendus chez Stripe (pause_collection), 2 = accès offert donné par la règle (pas d'abonnement Stripe)
ALTER TABLE users ADD COLUMN lead_free INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN lead_free_at INTEGER;
