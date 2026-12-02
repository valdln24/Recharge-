-- Reprise des clients : quand une vendeuse ou un vendeur ferme son compte et CHOISIT de confier ses clients
-- à sa ou son responsable d'équipe, la copie attend ici que la personne qui reprend ouvre Recharge.
-- Supprimée dès qu'elle est reprise, et au plus tard au bout de 90 jours. Recharge n'en fait rien d'autre.
CREATE TABLE IF NOT EXISTS handovers (
  id          TEXT PRIMARY KEY,
  to_user     TEXT NOT NULL,
  from_label  TEXT,
  data        BLOB NOT NULL,
  clients     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_handovers_to ON handovers(to_user);
