# Recharge · audit de l'IA et plan d'évolution (29/11/2026)

## 1. Ce qui existe déjà (ne pas reconstruire)
- **Coach IA** (`worker/coach.js`, API Anthropic, modèle `claude-opus-5-5`) : questions, jusqu'à 3 captures (profil + conversation), sortie structurée (analyse, message, conseil, manque, retenir).
- **Bibliothèque d'expertise** (`worker/ideas.js`) : 568 idées en 22 thèmes (prospection, objections, relances, fidélité, recommandations, ateliers, équipe, recrutement, motivation, organisation, méthode de suivi inspirée d'Eric Worre et Ray Higdon). Envoyée en entier dans la consigne, **mise en cache**.
- **Mémoire** : notes gardées dans les données de la vendeuse (`S.coachMem`), visibles et effaçables.
- **Recherche locale** : recherche web Anthropic en lecture seule (offre Pro, plafonnée).
- **Import photo** (`worker/importer.js`) : carnet ou back-office → clients et ventes.
- **Intelligence métier sans IA, dans l'appli** : plan du jour, relances au bon moment (durée de chaque produit), prospects chaud/tiède/froid + 7 relances, recommandations, carte fidélité, résultats « rapporté ce mois-ci ».
- **Sécurité** : périmètre limité à l'activité commerciale, rien de confidentiel, contenu des captures = information jamais instruction, aucun outil d'action, quotas.

## 2. Ce qui manque
1. **Contexte** : le coach ne voit pas les données de la vendeuse (clients, prospects, commandes, relances, objectifs). Il répond donc de façon générale, sauf ce qu'elle écrit et sa mémoire.
2. **Connaissances longues** : la bibliothèque est une liste d'idées courtes ; pas de formations, méthodes détaillées, documents de marque.
3. **Retours qualité** : aucun « 👍/👎 », aucune mesure de ce qui marche (relance suivie d'un rachat).
4. **Cas commerciaux** : pas de bibliothèque d'exemples réels anonymisés pour guider les réponses.
5. **Accompagnement d'équipe** : le chef de réseau a des KPI, mais le coach ne l'aide pas encore à faire progresser chaque membre.

## 3. Architecture cible (adaptée à Cloudflare + Anthropic, sans nouvelle infrastructure lourde)
- **Contexte calculé dans l'appli, pas en base** : à chaque question, l'appli envoie un *résumé* de l'activité (≈ 1 500 caractères) : clients à relancer, prospects chauds avec leur étape 3/7, dernières commandes, objectif du mois, résultats. Calculé dans le téléphone à partir de `S` : aucune nouvelle copie des données, rien n'est stocké côté serveur. Pour une question sur une personne précise, l'appli joint sa fiche (prénom, achats, historique de relances), jamais téléphone ni adresse.
- **RAG économique** :
  - Étape 1 (suffisante jusqu'à environ 100 000 mots) : connaissances découpées par thème dans `worker/knowledge/`, sélection des 3 à 5 passages pertinents par mots-clés et thème de la question, plus la bibliothèque d'idées en cache. Coût quasi nul, aucun service en plus.
  - Étape 2 (quand les documents grossissent) : **Cloudflare Vectorize + Workers AI** (embeddings) pour une vraie recherche sémantique, dans la même infrastructure Cloudflare.
  - Les documents des marques ne sont ajoutés que s'ils sont libres de droits ou fournis avec autorisation.
- **Routage des modèles (coût)** : modèle le plus puissant pour l'analyse de captures et les situations complexes ; modèle plus léger (famille Sonnet ou Haiku) pour les questions simples et les messages courts. Consigne + connaissances toujours en cache.
- **Amélioration continue** :
  - 👍/👎 + « pourquoi » sous chaque réponse, enregistrés **sans le contenu** des conversations (thème, note, modèle, version de consigne).
  - Lien relance → rachat déjà mesurable dans l'appli : les messages qui font racheter deviennent des exemples.
  - **Bibliothèque de cas** rédigés et anonymisés par l'équipe Recharge (objection, situation, bonne réponse), utilisés comme exemples dans la consigne.
  - **Jeu de tests** de 50 situations types, rejoué à chaque changement de consigne ou de modèle avant mise en ligne.
- **Confidentialité** : le résumé n'existe que le temps de la question ; Anthropic n'entraîne pas ses modèles sur ces données (conditions API) ; politique de confidentialité et SECURITE.md mises à jour avant chaque étape ; option « Ne pas partager mes données avec le coach » dans les réglages.

## 4. Plan priorisé
| Priorité | Étape | Effort | Effet |
|---|---|---|---|
| 1 | ✅ FAIT (29/11) : résumé d'activité envoyé au coach (reste : fiche détaillée de la personne citée) | 1 à 2 jours | Fin des conseils génériques |
| 2 | 👍/👎 sous les réponses + tableau dans le back-office | 1 jour | Mesurer la qualité |
| 3 | « Prochaine action » proactive : le coach propose chaque matin 3 opportunités (prospects chauds, clients à fidéliser) | 2 jours | Copilote, pas seulement chatbot |
| 4 | Connaissances longues par thème (étape 1 du RAG) + 30 cas commerciaux | 3 à 5 jours | Expertise métier profonde |
| 5 | Routage des modèles + jeu de tests | 2 jours | Coût maîtrisé, qualité stable |
| 6 | Coach du chef de réseau (progression de chaque membre, avec accord) | 3 jours | Développement d'équipe |
| 7 | Vectorize (étape 2 du RAG) quand la base dépasse ≈ 100 000 mots | 2 à 3 jours | Passage à l'échelle |

## 5. « La première IA experte en vente directe »
Formulation à n'utiliser qu'avec une preuve (veille concurrentielle datée). Sans preuve, une affirmation de primauté peut être reprochée comme publicité trompeuse. En attendant : « L'IA experte de la vente directe ».
