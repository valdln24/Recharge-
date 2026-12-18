# Plume ↔ Recharge — phase 1 : boîte de réception

Plume (agent personnel de Valentin) prépare des prospects qualifiés et des
changements de statut. Ils arrivent dans une **boîte de réception**
(`plume_inbox`), jamais directement dans les données du téléphone. Valentin
valide chaque élément sur `/app/plume.html` (« Préparé par Plume ») avant
fusion dans ses prospects locaux. L'IA propose, la vendeuse décide.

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

Lecture et décision (session Recharge normale, compte du périmètre
uniquement) : `GET /api/plume/inbox`, `POST /api/plume/inbox/:id/apply`,
`POST /api/plume/inbox/:id/dismiss`.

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
