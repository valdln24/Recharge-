-- Prix spécial d'une équipe (centimes TTC par personne), fixé depuis le back-office ; NULL = prix normal
ALTER TABLE teams ADD COLUMN price_month INTEGER;
ALTER TABLE teams ADD COLUMN price_year INTEGER;
