-- Règle des 5 : une nouvelle équipe a 30 jours pour réunir 5 personnes, sinon ses parts passent au prix Pro (et reviennent au tarif Équipe dès 5)
ALTER TABLE teams ADD COLUMN min_deadline INTEGER;
ALTER TABLE teams ADD COLUMN min_warned INTEGER DEFAULT 0;
ALTER TABLE teams ADD COLUMN below_min INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN team_pro INTEGER DEFAULT 0;
