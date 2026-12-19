-- Prix fondateur du 19/12/2026 (Essentiel 7,90, Pro 11,90, Équipe 9,90) : version de la grille déjà appliquée à l'abonnement de la personne
ALTER TABLE users ADD COLUMN founder_grid TEXT;
