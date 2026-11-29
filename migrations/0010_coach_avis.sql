-- Avis sur les réponses du coach (👍/👎) : aucune donnée de conversation, aucun identifiant de compte.
-- Seulement le jour, la note, la raison (liste fermée), le thème de la question, le mode, le modèle et la version de la consigne.
CREATE TABLE IF NOT EXISTS coach_feedback (
  at       INTEGER NOT NULL,
  day      TEXT NOT NULL,
  rating   INTEGER NOT NULL,
  reason   TEXT,
  theme    TEXT,
  mode     TEXT,
  model    TEXT,
  version  TEXT
);
CREATE INDEX IF NOT EXISTS idx_coach_feedback_day ON coach_feedback(day);
