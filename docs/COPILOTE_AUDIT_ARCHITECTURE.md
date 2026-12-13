# Recharge · copilote commercial — audit et architecture cible

> Phases 1 et 2 du cahier des charges « copilote de développement commercial » (13/12/2026).
> Rien n'est encore modifié dans l'appli : ce document sert à valider le cap avant de coder.
> Règles du projet respectées : on cache, on ne supprime pas ; pas de faux chiffres ; [À COMPLÉTER] quand on ne sait pas.

---

## 1. Audit de l'existant

### 1.1 Technique

| Élément | Constat | Verdict |
|---|---|---|
| Hébergement | Cloudflare Worker + fichiers statiques `public/` | **Garder** |
| Appli | Un seul fichier `public/app/index.html` (≈ 7 800 lignes) : état `S`, `render()`, `actions`, `openSheet` ; HTML généré en chaînes | **Garder**, découper progressivement (voir 2.7) |
| Données des vendeuses | `S` vit dans le téléphone (localStorage `recharge.v1`) et part en **bloc compressé** dans `backups` (Durable Object SQLite). Le serveur ne lit pas les clients en clair | **Garder** : c'est la promesse « vos clients restent à vous ». Conséquence : les KPI personnels se calculent **dans l'appli**, pas sur le serveur |
| Comptes, équipes, paiement | Tables SQL (`users`, `teams`, `challenges`, `kudos`, `place_requests`…), 29 migrations | **Garder** |
| API | `worker/index.js` (≈ 60 routes), `billing.js` (Stripe), `coach.js` (Anthropic), `importer.js` (import photo), `digest.js` (email du matin), `reminders.js`, `admin.js`, `gains.js` | **Garder** |
| Graphiques | Aucun composant graphique réutilisable (quelques barres en CSS) | **À créer** |
| Tests | `tests/run-gains.mjs` seulement ; le reste vérifié à la main avec Playwright | **À renforcer** (tests des formules KPI) |
| Sécurité | SECURITE.md, en-têtes `_headers`, liens de connexion hachés, IBAN chiffré | **Garder** |

### 1.2 Fonctions existantes (à conserver)

- **Aujourd'hui** : plan du jour (`todayList`, `planLeft`, `S.day`, `S.dayLog`), conseil du jour, relances, réassorts, suivis après achat, recommandations, promos, outils de prospection, bandeau carte bancaire.
- **Clients** : fiches, ventes (`S.sales`, commande multi-produits), cycle de réachat par produit, carte fidélité (statut `vip`), avis (`satLog`), historique (`S.events`), import photo/Excel/JSON, export PDF/Excel.
- **Prospects** : `S.prospects` avec température chaud/tiède/froid (`pHeat`), marché (`mkt`), 7 relances (`P_GOAL`), prochaine date (`next`), statut `open/lost/client`, ville, réseaux sociaux, « de la part de » (`referredBy`).
- **Résultats** : « Ce que Recharge vous a rapporté » (`worth()`), ce mois / depuis le début.
- **Coach IA** : questions, captures, mémoire, profil, recherche locale web (Pro), 568 idées, contexte d'activité (`activitySummary`).
- **Équipe** : organigramme vivant, tableau de bord du responsable (`tcDash`), « Qui accompagner en priorité » (`tcPriority`), suivi partenaire (`S.follow`), défis, podium, places en attente, partenaires sans Recharge.
- **Monétisation** : Stripe, prix fondateur, codes privés, parrainage, recommandation 25 % (branche `claude/loving-gates-pu6mxl`, pas en ligne).

### 1.3 Ce qui correspond déjà au cahier des charges

| Demande | Déjà là | Écart |
|---|---|---|
| Aujourd'hui = quoi faire maintenant | Plan du jour priorisé | Manque : vue d'ensemble chiffrée, raison/échéance visibles sur chaque action, « Reporter » |
| Contacts, une seule base | Clients et prospects | **Deux listes séparées** (`S.clients`, `S.prospects`) ; pas de « partenaires pro » ni de « relations » |
| Fiche individuelle | Fiche client, fiche prospect | Pas de tags, pas de source normalisée, doublons non vérifiés à l'ajout d'un prospect |
| KPI avec périodes et courbes | « Rapporté » ce mois / total | Pas de 7/30/90 j/12 mois, pas de comparaison, pas de courbes |
| Pipeline prospects | Statut + relances 1 à 7 | Pas d'étapes (à qualifier → converti), pas de Kanban |
| Mises en relation, recommandations | `referredBy`, demandes de reco | Pas d'objet « mise en relation » avec statuts |
| Moteur de recherche de prospects | Recherche locale du coach (web, Pro) | Pas de moteur structuré, pas de score, pas de source tracée |
| Équipe | Très avancé | Rien à refaire : harmoniser l'affichage |
| Coach partout | Onglet + FAB | Le coach ne connaît pas la page d'où on l'appelle |

### 1.4 Points d'attention relevés

1. **« Essayer gratuitement »** (CTA demandé) contredit la grille du 12/12 (« offre gratuite plus proposée », paiement dès le 1er jour). [À COMPLÉTER : Valentin choisit le CTA — « Créer mon compte » ou retour d'une offre d'essai.]
2. **Prospection par moteur de recherche** : il n'existe pas de base de personnes qu'on peut légalement interroger librement. Sources possibles et honnêtes :
   - **API Recherche d'entreprises** (data.gouv / INSEE SIRENE, gratuite, publique) : entreprises et indépendants par code NAF (esthétique, coiffure, kiné…) et commune. Donne le nom commercial, l'adresse, l'activité, la date de création. **Pas** d'email ni de téléphone.
   - Fiches d'établissements (Google Places, etc.) : conditions d'utilisation et coût à vérifier [À COMPLÉTER].
   - Import CSV/Excel et saisie manuelle par la vendeuse.
   - Réseaux sociaux : **aucune** recherche automatique (pas d'API autorisée pour ça) ; seulement des liens ouverts à la main.
   - RGPD : prospection B2B d'un professionnel sur son activité = intérêt légitime possible, avec information et opposition ; jamais de particuliers trouvés automatiquement.
3. **Cible** : le cahier parle d'« indépendants, professionnels de la vente directe, VDI ». VISION.md cible les VDI. Les mots de l'interface restent ceux des vendeuses (« clients », « partenaires d'équipe »). Attention au mot **« partenaire »** : il désigne déjà les membres d'équipe. Proposition : les contacts professionnels s'appellent **« Partenaires pro »** (commerçants, prescripteurs) et l'équipe garde « partenaires ».
4. Le chantier du 12/12 (grille Essentiel/Pro/Équipe, 25 %, multi-produits) est sur une autre branche : **le copilote doit partir de cette branche une fois validée**, sinon conflits garantis dans `public/app/index.html`.
5. Navigation actuelle : Aujourd'hui · Clients/Équipe · **+** · Coach · Menu. Le cahier demande Aujourd'hui · Contacts · Prospection · Équipe · Coach : il faut garder un accès au **+** (nouvelle vente) et au Menu (réglages, abonnement).

---

## 2. Architecture cible

### 2.1 Navigation

**Mobile (barre du bas, 5 entrées max)**

| Sans équipe | Avec équipe |
|---|---|
| Aujourd'hui · Contacts · **+** · Prospection · Coach | Aujourd'hui · Contacts · **+** · Équipe · Coach |

- Prospection, quand la personne est dans une équipe : onglet en haut de Contacts (« Clients · Prospects · Partenaires pro · Réseau ») et tuile du Menu.
- Le **+** ouvre un choix : Nouvelle vente · Nouveau contact · Nouvelle action (au lieu d'ouvrir directement la vente).
- Le Menu (réglages, abonnement, résultats, fidélité, carte…) passe en icône en haut à droite. On cache, on ne supprime pas.

**Ordinateur (≥ 960 px)** : barre latérale fixe avec les 5 espaces + Menu ; contenu au centre ; coach en panneau à droite (ouvrable sur chaque écran).

### 2.2 Les cinq espaces et leurs sous-rubriques

| Espace | Mission | Sous-rubriques |
|---|---|---|
| Aujourd'hui | Quoi faire maintenant | Vue d'ensemble (6 chiffres) · Mes priorités (plan du jour enrichi) · Briefing du coach · Agenda (rendez-vous, relances datées) |
| Contacts | Gérer ses relations | Tableau de bord · Clients · Prospects · Partenaires pro · Réseau (qui a recommandé qui) · Statistiques |
| Prospection | Trouver et convertir | Trouver · Mes prospects (pipeline) · Mises en relation · Recommandations · Partenariats · Statistiques |
| Équipe | Piloter, accompagner | Existant (Aujourd'hui / Organigramme / Résultats / Gérer) + plan d'accompagnement |
| Coach | Conseiller | Conversation + coach contextuel (bouton sur chaque écran, préremplit la page en cours) |

### 2.3 Modèle de données (dans `S`, sauvegardé comme aujourd'hui)

Principe : **une seule base de contacts**, sans casser les sauvegardes existantes.

- On **garde** `S.clients` et `S.prospects` (le serveur, le coach, l'export, l'équipe les lisent).
- On ajoute `S.contacts` pour les autres types (`pro` = partenaire pro, `rel` = relation) avec la même forme de base.
- Une fonction `allContacts()` construit la vue unique : `{ id, kind: "client"|"prospect"|"pro"|"rel", name, phone, email, city, source, tags, next, ref }`. Les catégories sont des **filtres** de cette vue.
- Un prospect qui devient client garde son lien (déjà fait : événement `pclient`).

Champs ajoutés (facultatifs, rétrocompatibles) :

| Champ | Où | Sens |
|---|---|---|
| `source` | tous | `perso`, `reco`, `recherche`, `partenaire`, `import`, `saisie`, `autre` (aujourd'hui déduit de `where`/`referredBy`) |
| `tags` | tous | liste libre |
| `stage` | prospects | `aqualifier`, `acontacter`, `contacte`, `attente`, `discussion`, `rdv`, `opportunite`, `converti`, `noninteresse`. Calculé depuis `status`/`contacts` si absent |
| `qual` | prospects, pro | `tres`, `pertinent`, `averifier`, `non` (qualification humaine) |
| `score` | résultats de recherche | `{ v: 0-100, why: [...], miss: [...], src, checkedAt }` |

Nouveaux objets :

- `S.intros` (mises en relation) : `{ id, target, via, type: "directe"|"reco"|"partenaire"|"recherche", canal, objectif, contexte, stage (13 étapes), next, log: [{d, s, note}] }`.
- `S.tasks` (actions libres, créées à la main ou par le coach après validation) : `{ id, who, label, why, due, prio, done, snooze }`.
- `S.searches` (recherches enregistrées) : `{ id, label, naf, zone, rayon, createdAt }` ; `S.excluded` : identifiants SIRET exclus.

Doublons : `findDup(name, phone, email)` (nom normalisé + téléphone sans espaces + email) appelé avant toute création de client, prospect, contact ou ajout depuis la recherche.

### 2.4 KPI — formules (calculées dans l'appli, jamais inventées)

Fenêtres : 7 j, 30 j, 90 j, 12 mois ; comparaison avec la fenêtre précédente de même durée. Si le dénominateur est 0 ou les dates manquent : **« Données insuffisantes »**.

| KPI | Formule | Source |
|---|---|---|
| Clients actifs | clients avec au moins une vente sur les 12 derniers mois glissants à la date de fin | `S.sales` |
| Nouveaux clients | clients dont la 1re vente est dans la période | `S.sales` |
| Taux de fidélisation | clients actifs au début **et** à la fin / clients actifs au début | `S.sales` |
| Taux de réachat | clients ayant racheté dans la période / clients dont la date estimée de réachat tombait dans la période | `S.sales` + cycles produits |
| Taux de relance effectuée | relances faites au plus tard 3 j après l'échéance / relances arrivées à échéance | `S.events` (types relance) |
| Inactifs | clients sans vente depuis plus de 2 cycles produits (ou 6 mois sans cycle connu) | `S.sales` |
| CA, panier moyen | somme des ventes avec prix / nombre de commandes avec prix ; ventes sans prix signalées | `S.sales`, `S.products` |
| Prospects ajoutés, contactés, convertis | par date d'événement | `S.prospects`, `S.events` |
| Taux de conversion | prospects devenus clients dans la période / prospects ouverts au début + ajoutés | idem |
| Taux de réponse **par canal** | réponses / messages envoyés sur ce canal (un dénominateur par canal, jamais additionnés) | `S.intros.log` (nouveau) |

Ces formules seront écrites dans un fichier testable (`public/app/kpi.js`, fonctions pures) avec des tests `node tests/run-kpi.mjs`. Chaque tuile KPI a un « i » qui affiche la formule.

### 2.5 Prospection : moteur de recherche

Chaîne : Recherche → résultat → score → « Ajouter aux prospects » (avec test de doublon) → mise en relation → suivi → conversion.

- **Source 1 (prête techniquement)** : API Recherche d'entreprises (`recherche-entreprises.api.gouv.fr`), appelée par le worker (`worker/prospect-search.js`, route `GET /api/prospect/search`), réservée aux abonnés IA, quota par jour, résultats non stockés côté serveur. Métier → code(s) NAF (table fixe, ex. 96.02B soins de beauté, 96.02A coiffure, 86.90E kiné…). [À COMPLÉTER : vérifier les conditions d'usage et le débit autorisé avant mise en ligne.]
- **Source 2** : import CSV/Excel (existe pour les clients ; à étendre aux prospects).
- **Source 3** : saisie manuelle.
- Chaque résultat affiche **sa source et sa date**. Jamais de téléphone ni d'email inventé : si l'API n'en donne pas, la fiche propose « Chercher le site » (lien de recherche ouvert par la personne) et « Préparer une visite ».

**Score de pertinence (0-100), pondérations modifiables dans `SCORE_W`**

| Critère | Poids | Calcul |
|---|---|---|
| Métier | 25 | code NAF dans la liste du métier cherché |
| Secteur | 20 | même section NAF |
| Cible de la vendeuse | 20 | correspondance avec `S.profile.cats` / univers |
| Localisation | 15 | même commune = 15, rayon ≤ 10 km = 10, ≤ 25 km = 5 |
| Informations vérifiables | 10 | établissement actif, adresse complète |
| Autres | 10 | entreprise individuelle (indépendant) |

Affiché : « Pertinence 86/100 — correspond au métier, dans votre zone… Manque : pas de site connu ». Avec la mention : **« Ce score dit si le profil correspond à votre recherche, pas si la personne est intéressée. »** Fiabilité (source officielle) et actualité (date de mise à jour SIRENE) affichées à part.

### 2.6 Coach : architecture

- **Contexte de page** : `coachAsk(question, ctx)` envoie `page` (aujourd'hui, fiche X, prospection…) et un résumé limité aux données de cette page. Le serveur ajoute une consigne par page dans `worker/coach.js`.
- **Briefing proactif sans IA** : règles locales (`briefing()` dans l'appli) — clients en période de réachat, prospects sans action depuis 14 j, recommandations non suivies, taux de relance en baisse. Chaque carte = raison + chiffre justificatif + priorité + action + « Demander au coach ». Gratuit en coût, testable, jamais inventé.
- **Passage à l'action** : le coach renvoie des propositions structurées (`actions: [{type: "task"|"reminder"|"contact", ...}]`) ; l'appli affiche « Ajouter » ; rien n'est créé sans appui. Aucun message externe envoyé par Recharge.

### 2.7 Design system

Tokens (remplacent les actuels, même noms de variables pour ne rien casser) :

| Variable | Avant | Après |
|---|---|---|
| `--o1` | #ff5e1f | **#F47732** |
| `--o-soft` | #fff0e6 | #FFF0E6 |
| `--bg` | #f7f5f2 | **#FFFCF8** |
| `--ink` | #101312 | **#202124** |
| `--surface-2` | #f3efea | **#F2F3F5** |

Composants à extraire (classes CSS + fonctions HTML) : `btn` (primaire/secondaire/discret), `kpiTile(label, value, delta, info)`, `chartLine(series)` et `chartBars(series)` en SVG maison (pas de librairie, pas de CDN), `periodPicker()`, `filterChips()`, `emptyState()`, `confirmSheet()`, `contactRow()`, `coachButton(ctx)`.

Découpage du fichier unique : on sort d'abord **le CSS** (`app.css`) et **les calculs** (`kpi.js`, fonctions pures testables). Le reste reste dans `index.html` tant que ça marche.

### 2.8 Droits d'accès (inchangés et rappelés)

- Clients, ventes, conversations, prospects, mises en relation : **jamais** visibles par un responsable d'équipe (le bloc de sauvegarde est lu seulement pour les chiffres d'équipe déjà autorisés par la CGU §6).
- Les nouveaux objets (`intros`, `tasks`, `contacts`) n'entrent **pas** dans les chiffres d'équipe, sauf des totaux qu'on ajoutera explicitement à la CGU.
- Données de démonstration : `?demo` (clé `recharge.demo`), séparées comme aujourd'hui.

---

## 3. Plan de réalisation (lots courts, chacun mis en ligne seulement sur « mets en ligne »)

| Lot | Contenu | Dépend de |
|---|---|---|
| **0** | Repartir de la branche du 12/12 une fois validée | Valentin |
| **1** ✓ | Design system : nouveaux tokens, verre, icônes (fait le 13/12, CSS resté dans index.html) | — |
| **2** ✓ | `kpi.js` + tests : formules section 2.4 (fait le 13/12 ; taux de réponse par canal : attend les mises en relation) | 1 |
| **3** ½ | Aujourd'hui : vue d'ensemble (4 chiffres) et briefing local faits le 13/12 ; restent : raison/échéance/Reporter sur chaque action, agenda | 1, 2 |
| **4** ✓ | Contacts : une rubrique (Clients, Prospects, Partenaires, Recos, Trouver), Partenaires pro (S.contacts), doublons, source (fait le 13/12 ; restent tags et statistiques Clients) | 2 |
| **5** ✓ | Navigation : Aujourd'hui · Contacts · + · Équipe (équipes seulement) · Coach, Menu en haut à droite (fait le 13/12) | 3, 4 |
| **6** ✓ | Prospection : 7 étapes (barre de comptage + filtre), mises en relation (S.intros, 4 types, 13 statuts, prochaine action), recommandations reçues et vue en colonnes (fait le 13/12) | 4 |
| **7** ✓ | Moteur « Trouver » : worker/prospect-search.js, annuaire public de l'État, 12 types de lieux, score expliqué (SCORE_W), 20 recherches/jour, Pro seulement, tests node tests/run-psearch.mjs et 6 dernières recherches gardées (S.searches) (fait le 13/12) | 6 |
| **8** ✓ | Coach contextuel : rubrique d'origine (page), étapes, partenaires, mises en relation et constats du briefing envoyés au coach (fait le 13/12) , et actions proposées en un appui (res.actions, S.tasks) | 3 |
| **9** ✓ | Équipe : « Le coach » dit qui accompagner d'abord et pourquoi (tcCoachSays), plan du jour en direct (tcPlanToday) et KPI équipe 7/30/90 j comparés à la période d'avant (worker/periods.js) (fait le 13/12) | 2 |
| **10** ½ | Landing : accroche « Ne laissez plus votre activité perdre des opportunités », 4 résultats (fait le 13/12) ; restent les vraies captures | 3, 4, 6 |
| **11** | Google Calendar (OAuth, lecture seule d'abord) | [À COMPLÉTER : priorité] |

## 4. Décisions (toutes acceptées par Valentin le 13/12)

1. CTA du site : « Essayer gratuitement » alors que l'offre gratuite n'est plus proposée ?
2. Partir de la branche du 12/12 (`claude/loving-gates-pu6mxl`) pour le copilote ?
3. Source du moteur de prospects : API publique des entreprises (sans téléphone ni email) pour commencer ?
4. Nouvelle couleur orange #F47732 (plus douce que l'actuelle #FF5E1F) aussi sur le site et le logo ?
