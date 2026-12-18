-- Boîte de réception Plume (phase 1) : prospects et statuts préparés par l'agent,
-- validés par la vendeuse dans l'appli avant fusion dans ses données locales.
CREATE TABLE IF NOT EXISTS plume_inbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  applied_at INTEGER
);
CREATE INDEX IF NOT EXISTS plume_inbox_user_status ON plume_inbox (user_id, status, created_at);
