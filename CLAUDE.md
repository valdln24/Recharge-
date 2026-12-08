# Recharge · consignes pour Claude

Recharge (getrecharge.fr) : appli web pour vendeuses et vendeurs à domicile (VDI). Promesse : « Vos clients rachètent. Au bon moment. »
Fondateur : Valentin. Lancement public le 1er décembre 2026.
Vision et cap (0,5 % du marché, puis l'IA coach commercial du VDI) : lire VISION.md avant toute nouvelle fonction.

## Règles permanentes (à respecter sans exception)
- Réponses en français, courtes, chaleureuses, pensées mobile d'abord. Écriture neutre (vendeuses et vendeurs).
- Aucun secret (clés Stripe, Resend, Anthropic…) dans le code ni dans le chat : ce sont des secrets Cloudflare. Ne jamais demander une clé dans le chat.
- Ne jamais demander ni stocker les identifiants du back-office d'une marque.
- Ne rien inventer : écrire [À COMPLÉTER : …]. Pas de faux chiffres ; toute estimation est présentée comme telle.
- « On cache, on ne supprime pas » (fonctions et pages).
- L'email personnel du fondateur est privé : jamais dans le code ni dans une requête externe. L'accès admin passe par le secret Cloudflare ADMIN_EMAILS.
- Pas de nouveaux emojis système dans l'interface (ceux déjà présents restent).
- Ne pas lancer de Skills automatiquement.

## Git et mise en ligne
- On travaille sur la branche `claude/conformite`. Commit + push à chaque étape terminée.
- La branche publiée est `claude/recharge-v0` (Cloudflare déploie depuis elle).
- Ne JAMAIS fusionner ni pousser sur `claude/recharge-v0` sans que Valentin écrive « mets en ligne ».
- Messages de commit en français, terminés par les lignes d'attribution demandées par la session.

## Technique
- Cloudflare Worker + fichiers statiques (`public/`), API dans `worker/` (index.js, billing.js, coach.js, importer.js, digest.js, reminders.js, admin.js, store.js).
- Comptes dans un Durable Object SQLite (`worker/store.js`, migrations `migrations/*.sql`).
- L'appli tient dans `public/app/index.html` (état `S`, `render()`, `actions`, `openSheet`). `?demo` = données d'exemple.
- Paiement Stripe (prix fixés côté serveur dans `TIERS`, `worker/billing.js`), emails Resend, coach IA Anthropic.
- Tests : `npx wrangler dev --local --port 8787 --var DEV_SHOW_LINK:true` puis Playwright. Vérif build : `npx wrangler deploy --dry-run`.
- Sécurité : voir SECURITE.md (14 attaques vérifiées, en-têtes dans `public/_headers`).

## Où on en est (26/11/2026)
- En ligne : jour 1, email du matin, pause d'abonnement, ergonomie simplifiée, sécurité, email de bienvenue après abonnement.
- Prix en ligne (03/12) : source unique public/pricing.json. Pro 14,90 €/mois ou 149 €/an ; Équipe 11,90 / 119 par personne dès 5 ; fondateur (100 premiers, jusqu’au 31/01/2027, garanti 12 mois via coupon Stripe) Pro 8,90 / 89, Équipe 7,90 / 79 (grille du 04/12, ne plus bouger avant le 31/01). Prix spécial par équipe dans le back-office (teams.price_month/price_year). Codes privés (offre Pro, ex. bêta fondateur 4,90 €) créés dans le back-office, table private_codes (migration 0015), lien /app/?code=… ; jamais affichés publiquement. Starter plus vendu (gardé pour les abonnés en cours). Résiliation en ligne : /app/#resilier. Contact : bonjour@getrecharge.fr.
- Version gratuite : 10 clients, sans IA (ni coach ni import photo), compte obligatoire (depuis le 02/12) : sans compte, l'appli n'affiche que « Me connecter / Créer mon compte gratuit » (le mode `?demo` reste libre). Le compte gratuit sauvegarde ces 10 clients. « Créer un compte » et « Tarifs » vont droit au choix de l'offre ; l'onboarding est réservé à « Analyser mon activité ».
- En ligne (27/11) : coach (3 captures, mémoire, 568 idées, recherche locale web en Pro), prospects chaud/tiède/froid + 7 relances, parrainage au mérite sans plafond (1 mois chacun), réseau/équipe (code, lien personnel par membre, 1 mois offert au nouveau membre, KPI du chef), section Équipes du back-office, bandeau « appli sans App Store ».
- En ligne (02/12) : compte obligatoire ; fermeture du compte = « Où vont vos clients ? » (garder en PDF/Excel, envoyer à qui reprend le suivi, confier au responsable d'équipe avec accord, table `handovers` 90 jours), jamais de suppression sans avoir gardé ou transmis ses clients ; Recharge ne récupère jamais les clients.
- En ligne (03/12) : coach renforcé (grille « message parfait », prospection en 4 temps, conversion sans pression, effort medium) ; profil du coach : la personne choisit Débutant (5 questions), Expérimenté (10) ou Expert (20), questions bonus, « Mon profil coach » ; profil envoyé au coach (`profil`).
- Limites à surveiller (Valentin paiera la montée de forfait, il faut le PRÉVENIR avant) : forfait Resend (emails par jour et par mois), forfait Cloudflare Workers (envois par exécution), email du matin plafonné à 300 personnes par jour (`worker/digest.js`), dépense Anthropic (limite mensuelle dans la console).
- En ligne (04/12) : équipe, 5 indicateurs de la tête de réseau (relances 7 j, ventes et CA du mois, nouveaux contacts, recommandations, statut actif/à accompagner/décroche), calculés à la volée depuis la sauvegarde des membres qui ont coché « Partager mes chiffres » (colonne users.team_share, migration 0013). Sous-équipe (08/12) : un membre voit les 5 indicateurs des personnes venues par son lien d'équipe (chaîne referred_by dans la même équipe) ; la tête de réseau voit « groupe de … ». Pyramide (back-office › Équipes › Membres) : placer n'importe qui sous n'importe qui (referred_by, anti-boucle), nom de groupe (users.group_name, migration 0016), accès offert, invitation par personne (copier ou email). Vue araignée (appli de la tête de réseau + back-office › Membres) : le réseau au centre, une bulle par groupe, un appui ouvre ses partenaires. Chaque réseau = une équipe isolée. Responsables (08/12) : la tête de réseau gère tout son réseau, un responsable de groupe les personnes sous lui, depuis l'appli (POST /api/team/place : déplacer, nommer le groupe). KPI « rapporté par Recharge » (même règle que worth()) par membre, groupe et réseau. Code privé rattachable à une équipe + un groupe (private_codes.team_id/under_id, migration 0017) : la personne rejoint directement le bon groupe au prix du code. Fiche partenaire (appui sur un nom) : rapporté par Recharge, plan du jour fait/prévu (S.dayLog, 60 jours), série de jours complets, prospection 7 j, liste de noms, chaud/tiède/froid, clients ; « À féliciter » (tmBravo) + message WhatsApp ; question au coach IA préremplie. Avis clients 7 j (satLog), usage du coach 7 j (S.coachLog, dont prospection), « À aider » (tmHelp), totaux par groupe sous l'araignée. Back-office : « Rattacher à un réseau » (teams.merged_into, migration 0018) : l'équipe passe entière dans le réseau parent, son code y mène, on ne supprime rien. Équipes dans les équipes (08/12), sans limite : toute personne qui a du monde sous elle est une équipe (teamTree/nodeHTML, champ up), on descend d'un appui, fil d'Ariane pour remonter ; accès direct « Mon équipe » sous le coach et en haut du menu (teamEntry). Back-office › Équipes › Membres : schéma du réseau (tête de réseau, équipes du premier palier dépliables avec tout leur contenu, puis indépendants directement sous la tête). Un seul lien d'équipe pour tout (09/12) : une personne seule arrive sous celle dont c'est le lien ; une personne déjà abonnée (Pro, offert…) garde son abonnement ; une tête de réseau qui ouvre le lien d'un autre réseau voit « Rejoindre avec mon équipe » et décide (toute son équipe passe dessous, teams.merged_into) ; un membre d'une autre équipe est renvoyé vers sa tête de réseau. Équipe vide : « Démarrer votre équipe en 3 étapes ». Sans équipe : « Collez votre lien d'équipe ». Quitter une équipe n'arrête que la part Équipe, jamais un abonnement personnel. Code bêta sans équipe : même prix en Pro comme en Équipe, jamais cumulé.
- Côté Valentin : ajout de l'activité Recharge en micro-entreprise sur son SIRET (message à Fiska d'abord), limites des codes promo Stripe, blocage du site par SFR à signaler, publier les 3 posts Instagram et les bannières.
