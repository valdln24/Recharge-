-- Équipe rattachée à un autre réseau (back-office) : ses membres passent dans le réseau parent, l'équipe est gardée (cachée), son code mène au parent
ALTER TABLE teams ADD COLUMN merged_into TEXT;
