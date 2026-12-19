# Plume ↔ Recharge — boîte de réception « Préparé pour toi »

Des prospects qualifiés et des changements de statut arrivent dans une
**boîte de réception** (`plume_inbox`), jamais directement dans les
données du téléphone. Chaque utilisatrice valide ses propres éléments sur
`/app/plume.html` (« Préparé pour toi ») avant fusion dans ses prospects
locaux. L'IA propose, la vendeuse décide.

## Généralisation (étape 1, en ligne)

- **Lecture et décision pour toutes** : `GET /api/plume/inbox`,
  `POST /api/plume/inbox/:id/apply` et `.../dismiss` fonctionnent pour
  toute utilisatrice authentifiée, avec **isolation stricte par
  `user_id`** dans chaque requête (tests d'isolation dans
  `tests/run-plume.mjs`).
- **Dépôt encore limité** : `POST /api/plume/inbox` par clé
  `PLUME_API_KEY` ne dépose que dans le compte de Valentin
  (`PLUME_USER_EMAIL` ou premier `ADMIN_EMAILS`). Aucune autre
  utilisatrice ne reçoit encore d'éléments par cette voie.
- **Accès depuis l'appli** : raccourci « Préparé pour toi » ajouté au
  manifeste PWA (`public/app/manifest.webmanifest`, appui long sur
  l'icône installée) et lien retour vers Recharge sur la page. Le
  monolithe `public/app/index.html` (1,2 Mo, non lisible en entier via
  l'API GitHub) n'a pas été modifié : l'entrée de navigation interne
  sera ajoutée lors d'une prochaine modification du monolithe, en
  réutilisant son système de navigation existant, plutôt que par une
  injection dans la réponse du Worker qui risquerait de casser l'appli.

### Comment le dépôt deviendra par utilisatrice

1. Table `api_keys` : empreinte SHA-256 de la clé, `user_id`, scopes
   (`inbox:write`), création, révocation, dernier usage. La clé en clair
   n'est montrée qu'une fois et jamais stockée.
2. Le dépôt authentifie la clé, résout le `user_id` propriétaire et
   dépose uniquement dans sa boîte ; quotas par compte et journalisation
   sans contenu.
3. À terme, le dépôt ne viendra plus d'une clé manuelle mais du service
   Recharge lui-même (connexion Instagram de l'utilisatrice + modèle IA),
   avec les limites de `docs/PLUME_IA_LIMITES.md` et le dossier
   `docs/META_REVIEW.md`.

## Questionnaire de prospection et moteur (en ligne)

Chaque utilisatrice remplit sa fiche sur `/app/prospection.html`
(lien depuis « Préparé pour toi ») : marque, produits à rachat uniquement,
zone, cible (clientes / partenaires / les deux), vouvoiement ou
tutoiement, style de message, rythme 3, 5 ou 10 profils par jour (20 avec pack), pause
possible. Fiche stockée côté serveur par `user_id`
(table `prospecting_profiles`, migration `0036`), jamais ses clientes.

- `GET /api/plume/profile` : sa fiche + compteur du jour + plafond.
- `PUT /api/plume/profile` : enregistre la fiche, validation des champs.
- `POST /api/plume/generate` : le moteur dépose les brouillons du jour
  dans sa boîte `plume_inbox` (angle + message prêt dans son style, via
  le modèle Anthropic déjà utilisé par le coach).

Garde-fous du moteur (`worker/prospecting.js`, tests dans
`tests/run-plume.mjs`) : fiche complète et active exigée, plan avec IA
exigé (Essentiel sans IA = 0, Pro / Équipe = plafond dur 20 générations
et 10 profils par jour et par personne, selon `docs/PLUME_IA_LIMITES.md`),
aucune génération pour un compte inactif, rythme quotidien respecté,
compteur par compte (générations, éléments, jetons, coût estimé en
micro-dollars, table `plume_generation_usage`).

**Sources de profils** : aucune source de profils réels n'est encore
branchée, et il n'y a aucun scraping Instagram. Le moteur dépose donc
des éléments clairement étiquetés `draft: true` /
`source: "brouillon_criteres"`, sans nom ni pseudo inventés, avec les
emplacements `[prénom]` et `[détail vrai]` à compléter. Point
d'extension : `generateDrafts({ candidates })` recevra de vrais profils
uniquement de sources licites avec provenance (connexion Instagram de
l'utilisatrice après revue Meta, critères et sources publiques licites),
et l'étiquette passera alors à `source_licite`.


## Activation (Valentin, dans Cloudflare)

1. Créer un secret long et aléatoire (32 caractères minimum).
2. Cloudflare → Worker Recharge → Settings → Variables and Secrets :
   ajouter le secret **`PLUME_API_KEY`** avec cette valeur.
3. Optionnel : définir **`PLUME_USER_EMAIL`** avec l'email du compte
   Recharge de Valentin. Sans elle, le premier email de `ADMIN_EMAILS`
   est utilisé. La clé ne donne accès qu'à ce seul compte.
4. Transmettre la clé à Plume via le formulaire sécurisé, jamais en clair
   dans un chat, un email ou le code. Pour révoquer : changer le secret.

Sans `PLUME_API_KEY`, les routes Plume répondent 404 : la fonctionnalité
est inactive par défaut.

## Endpoints

Dépôt par Plume (en-tête `X-Plume-Key`, comparaison en temps constant) :

```bash
curl -X POST https://getrecharge.fr/api/plume/inbox \
  -H "X-Plume-Key: VOTRE_CLE" -H "Content-Type: application/json" \
  -d '{"type":"prospect","payload":{"name":"Marion","handle":"marion.mood","heat":"tiède","angle":"Mamans de Dijon","message":"Bonsoir Marion…"}}'

curl -X POST https://getrecharge.fr/api/plume/inbox \
  -H "X-Plume-Key: VOTRE_CLE" -H "Content-Type: application/json" \
  -d '{"type":"status_update","payload":{"handle":"marion.mood","heat":"chaud","next":"2026-12-22","note":"A répondu, conversation ouverte"}}'
```

Types : `prospect`, `status_update`, `note`. Dédoublonnage des prospects
en attente par pseudo Instagram.

Lecture et décision (session Recharge normale, chaque utilisatrice pour
son propre compte uniquement) : `GET /api/plume/inbox`,
`POST /api/plume/inbox/:id/apply`, `POST /api/plume/inbox/:id/dismiss`.

## Roadmap

- Phase 2 — canaux : réponses Instagram/Facebook/LinkedIn suivies,
  messages préparés et envoyés avec validation, mails B2B (salles de
  sport, instituts, institutions), événements et rendez-vous.
- Phase 3 — cerveau métier : bibliothèque des techniques de vente directe
  (formulations, objections, relances) nourrie par les vraies
  conversations et leurs résultats.
- Généralisation : clés par utilisatrice, audit Instagram par captures
  via le coach existant, puis connexion Meta officielle par utilisatrice
  (revue d'application Meta requise).

## Stratégies marketing

Vision : Recharge ne dit pas seulement qui relancer ; il aide aussi à
trouver qui contacter et quoi publier, par niche et par équipe.

- **Plans de contenu Instagram par niche** : angles adaptés à la marque
  et au produit (beauté, nutrition, parfums, entretien…), fondés sur des
  situations vraies plutôt que des formules génériques.
- **Calendrier éditorial** : rythme tenable (par exemple 3 reels +
  1 carousel par semaine), thèmes récurrents, portes de conversation
  (sondage en story, mot-clé en DM, question choix).
- **Scripts stories/reels sans facecam** : B-roll, mains, bureau,
  téléphone, texte à l'écran, motion design ; produit en stories,
  conversation en DM.
- **Campagnes locales B2B** : salles de sport, instituts de beauté,
  commerces locaux — animations découverte, partenariats, mails et
  visites préparés avec validation avant envoi.
- **Événements** : ateliers, portes ouvertes, lives, rendez-vous de
  découverte, avec relances avant/après intégrées au pipeline.
- **Mesure des conversations générées** : l'indicateur principal n'est
  pas les vues mais les conversations ouvertes (clientes et partenaires
  séparées), les réponses, les rendez-vous et les rachats.

### Amélioration continue : apprendre de chaque équipe

Stratégie complète inspirée des meilleures pratiques de la vente
directe, ajustée en continu à partir des données réelles de chaque
équipe. La boucle d'apprentissage :

1. **Mesurer** — messages envoyés, taux de réponse, conversations
   ouvertes, rendez-vous, rachats, par formulation, par canal, par
   niche et par période.
2. **Comparer** — ce qui marche pour cette équipe contre ses propres
   résultats passés et, de façon agrégée et anonymisée, contre les
   pratiques des meilleures équipes ; jamais de classement nominatif
   entre utilisatrices sans accord.
3. **Recommander** — conseils de développement concrets inspirés des
   meilleurs de la vente directe : quelle formulation garder, quel
   angle tester, quel rythme tenir, où se perdent les conversations.
4. **Tester** — une hypothèse à la fois, sur une période définie,
   avec un critère de réussite fixé avant le test ; garder ce qui
   marche, abandonner le reste, et recommencer.

Garde-fous : aucun résultat garanti, aucun chiffre inventé ; les
recommandations citent les données réelles qui les fondent, signalent
quand l'échantillon est trop petit pour conclure, et la vendeuse valide
toujours avant envoi. Données personnelles : profils publics uniquement,
prospection cadrée RGPD (information, opposition, conservation limitée).

## Packs de profils supplémentaires (en ligne)

Inclus Pro / Équipe : 10 profils personnalisés et 20 générations par
jour et par personne. Pack supplémentaire (Prospection + et Leader par
membre d'équipe) : +10 profils et générations doublées, environ
4 €/mois. Essentiel : 0, pack ou non. Plafond de sécurité 20
profils/jour ; préparer ne veut pas dire tout envoyer le même jour, le
rythme humain protège les comptes Instagram et l'argument reste la
qualité.

Droit d'accès par compte dans `plume_packs` (migration `0037`), lu par
le moteur (`effectiveLimits` dans `worker/prospecting.js`), affiché sur
`/app/prospection.html` avec le rythme 20 débloqué seulement si un pack
est actif. Activation manuelle admin pour l'instant :
`POST /api/admin/plume-pack` avec `{ email, pack, confirm: true }`
(`pack` = `prospection_plus`, `leader`, ou `null` pour retirer ;
`until` optionnel), journalisée dans `admin_log`.

Aucun partage de revenu sur les packs : les 25 % de la leader ne
concernent que les abonnements Équipe, les packs sont 100 % Recharge.
Prix du pack environ 4 €/mois, à caler après mesure du coût réel.
Reste côté Stripe : supplément récurrent mensuel, achat depuis la page
prospection, écriture dans `plume_packs` (source `stripe`) à la
confirmation et au renouvellement, retrait à l'annulation.
