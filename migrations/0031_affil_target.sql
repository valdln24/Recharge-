-- Affiliation (14/12/2026) : la demande vise la personne dont c'est le lien (la downline la plus proche), pas seulement la tête de réseau
ALTER TABLE affil_requests ADD COLUMN to_user TEXT;
