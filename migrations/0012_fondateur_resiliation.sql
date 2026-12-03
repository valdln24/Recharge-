-- Prix fondateur garanti 12 mois (puis prix en vigueur, email d'information au moins 30 jours avant)
ALTER TABLE users ADD COLUMN founder_since INTEGER;      -- date de souscription au prix fondateur (ms)
ALTER TABLE users ADD COLUMN founder_period TEXT;        -- month ou year
ALTER TABLE users ADD COLUMN founder_notice_at INTEGER;  -- email « fin du prix fondateur » envoyé (ms)
-- Résiliation en ligne : date de la demande et date de fin d'accès annoncée par email
ALTER TABLE users ADD COLUMN cancel_requested_at INTEGER;
ALTER TABLE users ADD COLUMN cancel_effective_at INTEGER;
