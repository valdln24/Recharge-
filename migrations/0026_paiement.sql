-- Paiement échoué (statut Stripe past_due / unpaid / incomplete), relu au plus toutes les 12 h : l'appli propose « Mettre à jour ma carte »
ALTER TABLE users ADD COLUMN pay_status TEXT;
-- Options cochées au paiement (ex. « seance »), et date : la séance de démarrage reste à planifier tant que seance_done_at est vide
ALTER TABLE users ADD COLUMN addons TEXT;
ALTER TABLE users ADD COLUMN addons_at INTEGER;
