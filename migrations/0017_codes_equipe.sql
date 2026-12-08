-- Code privé rattaché à une équipe et à un groupe : la personne arrive directement au bon endroit (ex. SD Marketing, sous Team Aura)
ALTER TABLE private_codes ADD COLUMN team_id TEXT;
ALTER TABLE private_codes ADD COLUMN under_id TEXT;
