-- Affiliation entre équipes et avis d'arrivée (14/12/2026)
-- Une tête de réseau (ou une responsable) demande à placer une autre équipe sous elle ; la tête de réseau de cette équipe accepte ou refuse.
CREATE TABLE IF NOT EXISTS affil_requests (
  id TEXT PRIMARY KEY,
  from_user TEXT NOT NULL,
  from_team TEXT NOT NULL,
  to_team TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS affil_to ON affil_requests (to_team, status);
CREATE INDEX IF NOT EXISTS affil_from ON affil_requests (from_user, status);
-- Avis « X vient d'arriver sous vous » : NULL = pas encore vu par sa responsable. Les personnes déjà là sont considérées comme vues.
ALTER TABLE users ADD COLUMN arrival_ok INTEGER;
UPDATE users SET arrival_ok = 1 WHERE team_id IS NOT NULL;
