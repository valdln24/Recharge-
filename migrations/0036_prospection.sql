-- Questionnaire de prospection par utilisatrice + compteur du moteur IA.
-- La fiche ne contient que les critères choisis par la vendeuse (marque,
-- produits à rachat, zone, cible, ton, rythme), jamais ses clientes.
CREATE TABLE IF NOT EXISTS prospecting_profiles (
  user_id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  products TEXT NOT NULL,
  zone TEXT NOT NULL,
  target TEXT NOT NULL,
  address_form TEXT NOT NULL,
  style TEXT NOT NULL DEFAULT '',
  daily_count INTEGER NOT NULL DEFAULT 3,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Compteur quotidien du moteur : générations, éléments déposés, jetons et
-- coût estimé en micro-dollars. Aucun contenu de message n'est journalisé ici.
CREATE TABLE IF NOT EXISTS plume_generation_usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  generations INTEGER NOT NULL DEFAULT 0,
  items INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_u INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
