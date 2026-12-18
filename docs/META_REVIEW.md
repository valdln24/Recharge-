# Dossier de revue Meta — connexion Instagram des utilisatrices

État : **à préparer et à soumettre**. Aucune approbation Meta n'est acquise
ni promise. Ce document est le plan de dossier ; les noms exacts de
permissions et le parcours de connexion doivent être revérifiés dans le
tableau de bord Meta au moment de la soumission, car Meta fait évoluer
ses configurations (Instagram Login, Facebook Login, Unified Login).

## Objectif produit à démontrer

Une utilisatrice Recharge connecte **son propre** compte Instagram
professionnel, de sa propre initiative, pour :

1. auditer son compte (profil, publications, indicateurs qu'elle autorise) ;
2. recevoir des prospects qualifiés et des messages préparés dans sa boîte
   « Préparé pour toi », qu'elle valide un par un avant tout envoi ;
3. voir qui a répondu à quel message et mettre à jour sa pipeline.

Aucun envoi de masse, aucun envoi sans validation de l'utilisatrice,
aucune recherche libre de profils via l'API : les profils viennent de
sources licites et de critères qu'elle définit.

## Permissions à demander (minimum nécessaire)

À confirmer selon la configuration retenue dans le tableau de bord Meta
(les noms diffèrent selon le type de connexion) :

- **Profil et médias de base** (famille `instagram_business_basic` ou
  équivalent) : lire le profil et les publications du compte connecté,
  pour l'audit.
- **Indicateurs** (famille `*_manage_insights` si disponible dans la
  configuration) : seulement si l'audit affiche des métriques du compte.
- **Messages** (famille `*_manage_messages`) : lire les réponses reçues
  et envoyer les réponses **validées** par l'utilisatrice.
- **Commentaires** (famille `*_manage_comments`) : uniquement si la
  fonctionnalité commentaires est réellement livrée.
- **Publication** (famille `*_content_publish`) : **différée**. Ne pas la
  demander tant que Recharge ne publie pas à la place de l'utilisatrice.

Principe : ne demander que les permissions utilisées par des
fonctionnalités démontrables dans la vidéo et dans l'application de test.
Servir des comptes qui n'appartiennent pas à Recharge suppose en général
un accès avancé, une revue d'application et une vérification
d'entreprise : prévoir les délais, ne pas annoncer de date aux clientes.

## Parcours utilisateur à construire et à filmer

1. Dans Recharge : écran « Connecter mon Instagram » expliquant en clair
   ce qui sera lu, ce qui ne le sera pas, et que rien n'est envoyé sans
   validation.
2. Redirection vers la connexion officielle Meta ; l'utilisatrice choisit
   son compte professionnel et approuve les permissions.
3. Retour dans Recharge : état « Instagram connecté », bouton
   « Déconnecter » visible, suppression des jetons à la déconnexion.
4. Audit du compte affiché, puis premiers éléments dans
   « Préparé pour toi » : prospect, angle, message prêt.
5. L'utilisatrice valide ou écarte chaque élément ; l'envoi validé part
   depuis son compte ; la réponse reçue apparaît rattachée au prospect.

## Politique de confidentialité à prévoir

Page publique, en français, avant soumission, couvrant au minimum :

- données Instagram lues (profil, médias, indicateurs, messages) et
  finalités exactes, permission par permission ;
- ce qui n'est jamais fait : vente de données, envoi sans validation,
  lecture des comptes d'autres utilisatrices ;
- conservation limitée, suppression sur demande et à la déconnexion,
  procédure d'effacement des données reçues de Meta ;
- sous-traitants (hébergement Cloudflare, modèle d'IA, email) et
  transferts éventuels ;
- droits RGPD : accès, rectification, opposition, effacement, contact ;
- données de prospects tiers : profils publics uniquement, information
  et opposition, conservation courte, aucune donnée sensible.

## Vidéo de démonstration à tourner

Capture d'écran continue, compte de test, sans données réelles :

1. connexion Instagram depuis Recharge et écran d'autorisation Meta ;
2. audit affiché ;
3. élément « Préparé pour toi » validé puis écarté ;
4. message envoyé après validation, réponse reçue rattachée au prospect ;
5. déconnexion et suppression.

Chaque permission demandée doit être visible en action dans la vidéo.

## Avant soumission — checklist

- [ ] Configuration Meta choisie et noms de permissions revérifiés
- [ ] Vérification d'entreprise lancée
- [ ] Politique de confidentialité publiée et URL stable
- [ ] Compte de test fourni aux examinateurs, parcours reproductible
- [ ] Vidéo de démonstration tournée sur le parcours réel
- [ ] Jetons chiffrés au repos, révocation à la déconnexion testée
- [ ] Journalisation des appels API sans contenu de messages
