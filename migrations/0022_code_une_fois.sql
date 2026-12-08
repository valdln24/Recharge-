-- Code privé (bêta…) : une seule fois par personne. Après une résiliation, la réinscription se fait au prix normal.
ALTER TABLE users ADD COLUMN code_used TEXT;
