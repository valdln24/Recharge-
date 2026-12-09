-- Places en attente : une personne du réseau pas encore sur Recharge a sa place dans l'arbre (ligne users au plan 'attente', avec un nom et un lien à usage unique).
-- Quand elle s'inscrit avec ce lien, elle prend la place : les personnes rangées dessous passent sous elle.
ALTER TABLE users ADD COLUMN display_name TEXT;
ALTER TABLE users ADD COLUMN spot_token TEXT;
CREATE INDEX IF NOT EXISTS idx_users_spot ON users(spot_token);
-- Demande « je suis au-dessus de… » : envoyée au responsable direct, qui range les personnes en un appui (ou refuse)
CREATE TABLE IF NOT EXISTS place_requests (id TEXT PRIMARY KEY, team_id TEXT NOT NULL, from_user TEXT NOT NULL, to_user TEXT NOT NULL, note TEXT, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_place_req_to ON place_requests(to_user, status);
