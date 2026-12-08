-- Équipe vivante : défi d'équipe, bravos dans l'appli, invitations par email (limite anti-abus)
ALTER TABLE teams ADD COLUMN challenge TEXT;
CREATE TABLE IF NOT EXISTS kudos (id TEXT PRIMARY KEY, to_user TEXT NOT NULL, from_label TEXT, text TEXT, created_at INTEGER, seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS kudos_to ON kudos (to_user, seen);
CREATE TABLE IF NOT EXISTS team_invites (user_id TEXT NOT NULL, email TEXT NOT NULL, created_at INTEGER);
CREATE INDEX IF NOT EXISTS team_invites_user ON team_invites (user_id, created_at);
