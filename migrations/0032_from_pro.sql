-- Abonnement Pro passé au tarif Équipe en entrant dans une équipe : il repasse en Pro (et continue) si la personne quitte l'équipe
ALTER TABLE users ADD COLUMN from_pro INTEGER;
