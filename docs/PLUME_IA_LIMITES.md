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
