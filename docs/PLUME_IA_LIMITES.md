# Limites IA par plan et suivi du coût par utilisatrice active

Objectif : la fonctionnalité « Préparé pour toi » (audit, profils,
messages, conseils) doit rester rentable sur chaque plan. Le coût IA est
payé à l'usage au fournisseur du modèle ; il est financé par
l'abonnement, jamais facturé en surprise à l'utilisatrice.

## Principes

- **Plafond dur par utilisatrice et par jour**, appliqué côté serveur
  avant chaque génération ; au-delà, message clair et reprise le
  lendemain, jamais de génération silencieuse payante.
- **Compteur par utilisatrice** : générations, jetons entrée/sortie,
  coût estimé, par jour et par mois, rattachés au compte (pas au
  contenu des messages).
- **Coût par utilisatrice active** suivi chaque semaine : coût IA total
  du mois / utilisatrices ayant envoyé au moins une relance ou validé un
  élément dans le mois. Alerte interne si ce coût dépasse un seuil fixé
  par plan.
- **Cache et réutilisation** : audit recalculé seulement si le compte a
  changé ; formulations et conseils réutilisés quand le contexte est le
  même ; petits modèles pour les tâches simples, modèle fort pour
  l'audit et les messages.
- **Aucune génération pour les comptes inactifs** : pas de profils ni de
  conseils produits pour une utilisatrice qui ne s'est pas connectée.

## Plafonds de départ proposés (à ajuster sur données réelles)

| Plan | Générations IA / jour | Profils préparés / jour | Audit complet |
| --- | --- | --- | --- |
| Essentiel (sans IA) | 0 | 0 | Non |
| Pro | 20 | 5 | 1 / semaine |
| Équipe | 20 / personne | 5 / personne | 1 / semaine / personne |

Ces chiffres sont des garde-fous de départ, pas des promesses
commerciales : les relever seulement si le coût par active et la marge
le permettent, les baisser si l'usage réel montre du gaspillage.

## Suivi hebdomadaire (dimanche)

- coût IA total et coût par utilisatrice active, par plan ;
- générations par active et taux de validation des éléments préparés ;
- conversations créées par euro de coût IA ;
- utilisatrices au plafond plusieurs jours de suite (signal de valeur
  ou d'abus, à distinguer avant de relever les limites).

## Packs de profils supplémentaires (en ligne, activation admin)

| Offre | Profils préparés / jour | Générations IA / jour |
| --- | --- | --- |
| Essentiel (sans IA) | 0 | 0 |
| Pro / Équipe inclus | 5 / personne | 20 / personne |
| Pack Prospection + | 10 | 50 |
| Pack Leader (équipe) | 10 / membre | 50 / membre |

- Droit d'accès par compte : table `plume_packs` (migration `0037`),
  lu par le moteur à chaque génération ; pack expiré ou retiré = retour
  aux plafonds inclus. Essentiel reste à 0 même avec un pack : les packs
  supposent un plan avec IA.
- **Plafond absolu : 10 profils par jour**, quel que soit le pack. Ce
  n'est pas l'argument de vente : en prospection à froid, 10 nouveaux
  contacts par jour est déjà beaucoup. L'argument est la qualité des
  profils et des messages, un rythme humain qui protège le compte
  Instagram, et les générations supplémentaires (angles, variantes,
  réponses préparées) sans attendre le lendemain.
- **Aucun partage sur les packs** : les 25 % de la leader ne concernent
  que les abonnements Équipe. Les packs sont un supplément 100 %
  Recharge.
- Prix proposé : +9,90 €/mois, **à confirmer par Valentin après mesure
  du coût réel** par le compteur `plume_generation_usage`. Aucun prix
  définitif n'est affiché aux utilisatrices pour le moment.
- Activation actuelle : manuelle par l'admin
  (`POST /api/admin/plume-pack`, confirmation explicite, journalisée).
  Étape Stripe restante : créer le supplément récurrent mensuel, ajouter
  l'achat depuis la page prospection, et écrire dans `plume_packs`
  (source `stripe`, dates de période) à la confirmation du paiement et
  à chaque renouvellement ; retirer le droit à l'annulation ou à
  l'échec de paiement définitif. Les suppléments Stripe existants
  (`pricing.json` addons) sont des options uniques au moment du
  paiement initial, pas un abonnement récurrent ajoutable après coup :
  le branchement propre demande donc ce travail dédié, sans toucher aux
  secrets.
