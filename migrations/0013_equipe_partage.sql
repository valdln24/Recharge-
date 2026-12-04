-- Partage des chiffres avec la tête de réseau : uniquement avec l'accord du membre (0 = non partagé)
ALTER TABLE users ADD COLUMN team_share INTEGER DEFAULT 0;
