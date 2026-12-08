-- Défis et challenges : lancés par la tête de réseau ou un responsable, pour sa propre lignée seulement
CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, team_id TEXT NOT NULL, by_user TEXT NOT NULL, mode TEXT NOT NULL, kind TEXT NOT NULL, target INTEGER, days INTEGER, start TEXT, end_day TEXT, prize TEXT, stopped INTEGER DEFAULT 0, created_at INTEGER);
CREATE INDEX IF NOT EXISTS challenges_team ON challenges (team_id, end_day);
