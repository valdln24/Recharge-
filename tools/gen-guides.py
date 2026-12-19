#!/usr/bin/env python3
"""Génère les pages SEO de getrecharge.fr à partir du gabarit public/clients/index.html."""
import json, re, html, os, sys
ROOT = "/home/user/Recharge-/public"
tpl = open(f"{ROOT}/clients/index.html", encoding="utf-8").read()
head_end = tpl.index("</head>")
head = tpl[:head_end]
body_top = tpl[tpl.index("<body>"):tpl.index('<main id="top">')]
final = tpl[tpl.index('<section class="final reveal">'):tpl.index("</main>")]
tail = tpl[tpl.index("</main>"):]
body_top = body_top.replace(' class="on" aria-current="page"', "")

BASE = "https://getrecharge.fr"
ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'

def cta(title, text, href="/analyse/", label="Analyser mon activité"):
    return f'<div class="gcta"><p><b>{title}</b>{text}</p><a class="btn orange" href="{href}">{label}{ARROW}</a></div>'

PRIX = ('<p>Essentiel : <b data-prix="essentiel.month">9,90 €</b> par mois, sans IA (<span data-fondateur>prix fondateur <b data-prix="essentiel.founderMonth">7,90 €</b></span>). '
        'Pro : <b data-prix="pro.month">19,90 €</b> par mois, avec Pépite, le coach IA '
        '(<span data-fondateur>prix fondateur <b data-prix="pro.founderMonth">11,90 €</b> pour les 100 premières personnes</span>). '
        'Équipe : <b data-prix="equipe.month">14,90 €</b> par mois et par personne. Sans engagement : on arrête quand on veut, en ligne.</p>')

PAGES = []
def page(slug, title, h1, desc, crumb, body, faq, related, kind="Article"):
    PAGES.append(dict(slug=slug, title=title, h1=h1, desc=desc, crumb=crumb, body=body, faq=faq, related=related, kind=kind))

REL = {
 "outil-vdi": ("Outil VDI", "L'appli pour suivre, relancer et développer"),
 "logiciel-vente-a-domicile": ("Logiciel de vente à domicile", "Ce qu'il doit faire, et ce qui est en trop"),
 "crm-vdi": ("CRM pour VDI", "Un suivi clients pensé pour la vente directe"),
 "relancer-ses-clientes": ("Relancer ses clientes", "Quand, comment, et 8 messages prêts"),
 "fichier-clients-vdi": ("Fichier clients VDI", "Quitter Excel et le carnet"),
 "trouver-des-clients-vente-a-domicile": ("Trouver des clients", "12 pistes concrètes en vente à domicile"),
 "animer-equipe-vdi": ("Animer son équipe VDI", "Suivre, accompagner, motiver sans s'épuiser"),
}

# 1 ─ Outil VDI
page("outil-vdi", "Outil VDI : l'appli pour suivre vos clients et relancer au bon moment · Recharge",
 "L'outil des VDI pour <em>ne plus perdre une vente.</em>",
 "Recharge est l'outil des VDI (vendeuses et vendeurs à domicile) : suivi des clients, relance à la fin de chaque produit, prospects, carte fidélité, équipe et coach IA. Sur téléphone, sans installation.",
 "Outil VDI",
 f"""
<p class="lead">Vous vendez à domicile, en réunion, sur Instagram ou par bouche-à-oreille ? Vos clients rachètent quand leur produit se termine… à condition que vous les recontactiez au bon moment. Recharge est l'outil qui s'en charge pour vous.</p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#pourquoi">Pourquoi un outil dédié aux VDI</a></li><li><a href="#fait">Ce que fait Recharge, concrètement</a></li><li><a href="#journee">Une journée avec Recharge</a></li><li><a href="#compare">Carnet, Excel, CRM ou outil VDI ?</a></li><li><a href="#prix">Combien ça coûte</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="pourquoi">Pourquoi un outil pensé pour les VDI ?</h2>
<p>Les logiciels de gestion classiques sont faits pour des commerciaux salariés ou des boutiques. La vente directe fonctionne autrement :</p>
<ul><li><strong>Le rachat dépend de la durée du produit.</strong> Un gel, une crème ou un complément se termine à une date que l'on peut prévoir. C'est le meilleur moment pour reprendre contact.</li>
<li><strong>Tout passe par le téléphone.</strong> WhatsApp, SMS, Instagram : l'outil doit vivre là où vous écrivez.</li>
<li><strong>On démarre souvent avec un carnet.</strong> Il faut pouvoir récupérer ses clients sans tout retaper.</li>
<li><strong>On grandit en équipe.</strong> Recruter, accompagner et suivre son groupe fait partie du métier.</li></ul>
<h2 id="fait">Ce que fait Recharge, concrètement</h2>
<h3>1. Il vous dit qui relancer, chaque matin</h3>
<p>Vous notez une vente en 10 secondes (ou à la voix). Recharge calcule la fin du produit selon sa durée et la quantité, puis vous prévient quelques jours avant. Le message est déjà écrit, avec le prénom et le produit : vous l'envoyez sur WhatsApp en un appui.</p>
<h3>2. Il suit vos prospects jusqu'à l'achat</h3>
<p>Chaque personne rencontrée devient un prospect : chaud, tiède ou froid, avec son étape et sa prochaine date de relance. Vous savez à tout moment où vous en êtes, sans rien oublier.</p>
<h3>3. Il fidélise</h3>
<p>Carte fidélité numérique, pipeline client (nouveau, régulier, fidèle, ambassadeur, à réveiller), promos ciblées sur les personnes qui ont acheté ou montré de l'intérêt pour un produit.</p>
<h3>4. Il vous coache</h3>
<p>Pépite, le coach IA de Recharge (offre Pro), connaît la vente directe : qui contacter aujourd'hui et comment, réponse à une objection, idée de publication, préparation d'un rendez-vous. Elle s'appuie sur votre activité réelle.</p>
<h3>5. Il fait grandir votre équipe</h3>
<p>Avec l'offre Équipe, chaque responsable voit qui avance, qui a besoin d'aide et qui accompagner en priorité. Les clients de chacun restent privés : jamais visibles par l'équipe.</p>
{cta("Combien de ventes vous échappent ?", "En 2 minutes, sans compte : l'analyse estime ce que des relances au bon moment pourraient vous rapporter.")}
<h2 id="journee">Une journée avec Recharge</h2>
<table><tr><th>Moment</th><th>Ce que vous faites</th></tr>
<tr><td>Le matin</td><td>Vous ouvrez « Aujourd'hui » : la liste des personnes à recontacter, dans l'ordre, avec le message prêt.</td></tr>
<tr><td>Dans la journée</td><td>Une vente ? Vous la dictez : « Julie a pris 2 gels aloe vera ». Une rencontre ? Elle devient un prospect.</td></tr>
<tr><td>Le soir</td><td>Votre plan du jour est terminé, vous voyez ce que Recharge vous a rapporté.</td></tr></table>
<h2 id="compare">Carnet, Excel, CRM ou outil VDI ?</h2>
<table><tr><th></th><th>Carnet / Excel</th><th>CRM généraliste</th><th>Recharge</th></tr>
<tr><td>Date de rachat calculée</td><td>Non</td><td>Rarement</td><td>Oui, par produit</td></tr>
<tr><td>Message prêt sur WhatsApp</td><td>Non</td><td>Non</td><td>Oui</td></tr>
<tr><td>Pensé pour le téléphone</td><td>Moyen</td><td>Variable</td><td>Oui</td></tr>
<tr><td>Prospects chaud / tiède / froid</td><td>À la main</td><td>À paramétrer</td><td>Inclus</td></tr>
<tr><td>Suivi d'équipe de vente directe</td><td>Non</td><td>Non</td><td>Oui (offre Équipe)</td></tr></table>
<h2 id="prix">Combien ça coûte ?</h2>
{PRIX}
<p>Recharge fonctionne avec toutes les marques : vous ajoutez vos produits en les choisissant dans un catalogue de plus de 470 produits courants, ou à la main.</p>
""",
 [("C'est quoi, un VDI ?", "VDI signifie vendeur ou vendeuse à domicile indépendant. C'est le statut de nombreuses personnes qui vendent les produits d'une marque de vente directe, en réunion, à domicile ou sur les réseaux sociaux."),
  ("Recharge fonctionne-t-il avec ma marque ?", "Oui. Recharge est indépendant des marques : vous ajoutez vos propres produits, avec leur durée. Recharge ne demande jamais vos identifiants du back-office de votre marque."),
  ("Faut-il installer une application ?", "Non. Recharge s'ouvre dans le navigateur de votre téléphone, et vous pouvez l'ajouter à l'écran d'accueil comme une appli, sans passer par l'App Store."),
  ("Mes clients sont-ils en sécurité ?", "Vos clients restent à vous. Ils ne sont jamais visibles par votre équipe ni par votre marque, et vous pouvez les exporter à tout moment."),
  ("Y a-t-il un engagement ?", "Non. L'abonnement est sans engagement et se résilie en ligne.")],
 ["relancer-ses-clientes", "crm-vdi", "trouver-des-clients-vente-a-domicile"], kind="SoftwareApplication")

# 2 ─ Logiciel de vente à domicile
page("logiciel-vente-a-domicile", "Logiciel de vente à domicile : le guide pour bien choisir · Recharge",
 "Logiciel de vente à domicile : <em>ce qu'il doit vraiment faire.</em>",
 "Quel logiciel choisir pour la vente à domicile ? Les 7 fonctions utiles, ce qui est en trop, les questions à poser avant de payer, et comment Recharge y répond.",
 "Logiciel de vente à domicile",
 f"""
<p class="lead">Un logiciel de vente à domicile doit vous faire gagner des ventes, pas du travail administratif. Voici ce qui compte vraiment quand on vend en direct, et ce qui ne sert à rien.</p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#utile">Les 7 fonctions vraiment utiles</a></li><li><a href="#trop">Ce dont vous n'avez pas besoin</a></li><li><a href="#questions">5 questions à poser avant de payer</a></li><li><a href="#recharge">Comment Recharge y répond</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="utile">Les 7 fonctions vraiment utiles</h2>
<ol>
<li><strong>Le suivi des clients avec l'historique des commandes.</strong> Qui a pris quoi, quand, et combien de fois.</li>
<li><strong>La relance au bon moment.</strong> Le logiciel doit savoir quand un produit se termine et vous le rappeler. C'est là que se jouent les ventes répétées.</li>
<li><strong>Des messages prêts à envoyer.</strong> Écrire chaque relance prend du temps ; un bon outil vous propose le texte, que vous adaptez.</li>
<li><strong>Le suivi des prospects.</strong> Les personnes intéressées qui n'ont pas encore acheté, avec la date de la prochaine relance.</li>
<li><strong>La fidélité.</strong> Une carte fidélité simple, et la possibilité de cibler une promo sur les bonnes personnes.</li>
<li><strong>Des chiffres lisibles.</strong> Chiffre d'affaires, clients actifs, taux de rachat : de quoi savoir si vous progressez.</li>
<li><strong>Le travail en équipe</strong>, si vous recrutez : voir qui avance et qui a besoin d'aide.</li></ol>
<h2 id="trop">Ce dont vous n'avez pas besoin</h2>
<ul><li>Des dizaines de champs à remplir pour chaque client.</li><li>Un logiciel pensé pour ordinateur, alors que vous travaillez sur téléphone.</li><li>Une gestion de stock complexe si votre marque livre directement.</li><li>Des tableaux de bord que vous n'ouvrirez jamais.</li></ul>
<div class="box"><b>La règle simple</b><p>Si noter une vente prend plus de 30 secondes, vous ne le ferez pas tous les jours. Et un logiciel à moitié rempli ne relance personne.</p></div>
<h2 id="questions">5 questions à poser avant de payer</h2>
<ol><li>Puis-je récupérer mes clients actuels sans tout retaper (photo du carnet, fichier Excel) ?</li><li>Le logiciel fonctionne-t-il avec ma marque, et me demande-t-il mes identifiants (il ne devrait pas) ?</li><li>Mes clients restent-ils à moi si j'arrête, et puis-je les exporter ?</li><li>Y a-t-il un engagement ?</li><li>Est-ce utilisable en 2 minutes par jour sur mon téléphone ?</li></ol>
<h2 id="recharge">Comment Recharge y répond</h2>
<p>Recharge a été conçu pour la vente directe : fin de produit calculée et relance du jour, messages prêts pour WhatsApp, prospects chaud / tiède / froid, carte fidélité, pipeline client, résultats, équipe. Vos clients s'importent depuis une photo de votre carnet ou un fichier Excel, et restent toujours à vous.</p>
{PRIX}
{cta("Voyez ce que Recharge vous rapporterait", "Une estimation en 2 minutes, à partir de votre activité. Une estimation, pas une promesse.")}
""",
 [("Un tableur Excel ne suffit-il pas ?", "Excel garde une liste, mais ne vous dit pas qui relancer aujourd'hui ni avec quel message. Dans la vente directe, c'est la relance au bon moment qui fait la différence."),
  ("Le logiciel de ma marque ne suffit-il pas ?", "Le back-office d'une marque sert surtout à commander. Il ne suit pas toujours vos prospects, vos relances ni vos messages. Recharge vient en complément, sans jamais vous demander vos identifiants."),
  ("Combien coûte un logiciel de vente à domicile ?", "Recharge commence à 9,90 € par mois (Essentiel, sans IA). L'offre Pro, avec le coach IA, est à 19,90 € par mois, avec un prix fondateur pour les 100 premières personnes. Sans engagement."),
  ("Puis-je l'utiliser sur iPhone et Android ?", "Oui, dans le navigateur, et vous pouvez l'ajouter à l'écran d'accueil comme une appli.")],
 ["outil-vdi", "crm-vdi", "fichier-clients-vdi"], kind="SoftwareApplication")

# 3 ─ CRM VDI
page("crm-vdi", "CRM pour VDI : un suivi clients pensé pour la vente directe · Recharge",
 "Un CRM pour VDI, <em>sans la complexité d'un CRM.</em>",
 "CRM pour VDI et vente directe : suivi des clients et des prospects, relances automatiques à la fin des produits, pipeline, messages WhatsApp prêts. Simple, sur téléphone.",
 "CRM pour VDI",
 f"""
<p class="lead">Un CRM, c'est un outil de gestion de la relation client : il garde la trace de chaque personne et vous dit quoi faire ensuite. Dans la vente directe, il doit surtout répondre à une question : <strong>qui dois-je recontacter aujourd'hui ?</strong></p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#diff">Ce qui change pour un VDI</a></li><li><a href="#pipeline">Deux pipelines : prospects et clients</a></li><li><a href="#auto">Ce qui doit être automatique</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="diff">Ce qui change pour un VDI</h2>
<p>Un CRM d'entreprise suit des « opportunités » longues avec des devis. Un VDI suit des personnes qui rachètent régulièrement des produits de consommation. Le moment clé n'est pas la signature d'un contrat : c'est <strong>la fin du produit</strong>. Un bon CRM pour VDI se règle donc sur la durée de chaque produit.</p>
<h2 id="pipeline">Deux pipelines : prospects et clients</h2>
<h3>Le pipeline prospects</h3>
<p>Dans Recharge, chaque prospect avance par étapes, de la première prise de contact à l'achat. Vous le voyez en liste ou en colonnes, avec sa chaleur (chaud, tiède, froid) et sa prochaine relance. Recharge prévoit plusieurs relances, chacune différente, à un rythme adapté.</p>
<h3>Le pipeline clients</h3>
<p>Il se calcule tout seul à partir des commandes : <strong>Nouveau</strong> (une commande), <strong>Régulier</strong> (deux ou plus), <strong>Fidèle</strong> (carte fidélité), <strong>Ambassadeur</strong> (a recommandé quelqu'un), <strong>À réveiller</strong> (plus de commande depuis 90 jours). Un appui suffit pour cibler un groupe.</p>
<h2 id="auto">Ce qui doit être automatique</h2>
<ul><li>La date de relance, calculée à chaque vente.</li><li>Le message, prérempli avec le prénom et le produit.</li><li>Le classement des clients dans le pipeline.</li><li>Les rappels dans votre agenda (Apple, Google, Outlook), si vous le souhaitez.</li><li>Le ciblage par produit : qui l'a acheté, et qui s'y est intéressé sans l'acheter.</li></ul>
<div class="box"><b>À retenir</b><p>Un CRM utile est un CRM que l'on remplit sans effort : vente dictée en une phrase, import depuis une photo du carnet, produits choisis dans un catalogue.</p></div>
{PRIX}
{cta("Essayez avec vos propres chiffres", "L'analyse gratuite montre en 2 minutes où votre activité perd des ventes.")}
""",
 [("Quelle différence entre un CRM et un fichier clients ?", "Un fichier garde des informations. Un CRM vous dit quoi faire avec : qui relancer, quand, et avec quel message."),
  ("Recharge remplace-t-il un CRM comme HubSpot ou Salesforce ?", "Pour un VDI, oui : Recharge reprend l'essentiel d'un CRM (contacts, pipeline, relances, résultats) sans la complexité, et ajoute ce qui est propre à la vente directe : fin de produit, messages WhatsApp, carte fidélité, équipe."),
  ("Puis-je importer mes contacts ?", "Oui : depuis une photo de votre carnet, une capture d'écran de votre back-office ou un fichier Excel."),
  ("Mes données sont-elles partagées avec ma marque ou mon équipe ?", "Non. Vos clients sont privés. Dans une équipe, seuls des chiffres d'activité sont visibles par les responsables, jamais les clients.")],
 ["outil-vdi", "logiciel-vente-a-domicile", "fichier-clients-vdi"], kind="SoftwareApplication")

# 4 ─ Relancer ses clientes
page("relancer-ses-clientes", "Comment relancer ses clientes en vente à domicile (+ 8 messages) · Recharge",
 "Relancer ses clientes <em>sans être lourde.</em>",
 "Comment relancer ses clientes en vente à domicile : le bon moment, la bonne fréquence, le bon canal, et 8 messages prêts à copier pour WhatsApp et SMS.",
 "Relancer ses clientes",
 f"""
<p class="lead">Beaucoup de vendeuses et de vendeurs à domicile n'osent pas relancer, par peur de déranger. Pourtant, une cliente qui arrive au bout de son produit est souvent contente qu'on pense à elle. Tout est une question de moment et de ton.</p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#moment">Le bon moment</a></li><li><a href="#regles">Les 6 règles d'une relance qui ne dérange pas</a></li><li><a href="#messages">8 messages prêts à copier</a></li><li><a href="#pas">Quand elle ne répond pas</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="moment">Le bon moment : juste avant la fin du produit</h2>
<p>Le meilleur moment pour relancer, c'est <strong>quelques jours avant que le produit se termine</strong>. Trop tôt, elle n'en a pas besoin. Trop tard, elle a déjà acheté ailleurs ou s'en passe.</p>
<p>Pour le connaître, il suffit de la durée du produit et de la date d'achat. Exemple : un produit de 30 jours acheté le 1er du mois se relance vers le 25. Avec deux produits, on compte 60 jours. Recharge fait ce calcul pour chaque vente et vous prévient le bon jour.</p>
<h2 id="regles">Les 6 règles d'une relance qui ne dérange pas</h2>
<ol><li><strong>Parlez d'elle avant de parler du produit.</strong> « Comment ça se passe avec ta crème ? » plutôt que « Tu en reprends ? ».</li>
<li><strong>Utilisez son prénom</strong> et citez le produit qu'elle a pris.</li>
<li><strong>Un seul message, court.</strong> Trois lignes maximum.</li>
<li><strong>Posez une question simple</strong>, à laquelle on peut répondre en un mot.</li>
<li><strong>Proposez, n'insistez pas.</strong> « Je peux t'en mettre de côté si tu veux » laisse la porte ouverte.</li>
<li><strong>Choisissez son canal</strong> : celui où elle vous répond d'habitude (WhatsApp, SMS, Instagram).</li></ol>
<h2 id="messages">8 messages prêts à copier</h2>
<div class="tpl"><small>Fin de produit (tu)</small><p>Coucou Julie ! Ton gel aloe doit bientôt arriver au bout. Tu l'aimes toujours autant ? Je peux t'en mettre un de côté si tu veux.</p></div>
<div class="tpl"><small>Fin de produit (vous)</small><p>Bonjour Madame Martin, votre crème de jour doit bientôt se terminer. Êtes-vous toujours satisfaite ? Je peux vous en réserver une si vous le souhaitez.</p></div>
<div class="tpl"><small>Première commande, quelques jours après</small><p>Coucou Sarah ! Alors, ces premiers jours avec ta crème ? N'hésite pas si tu as une question sur l'utilisation.</p></div>
<div class="tpl"><small>Elle avait hésité</small><p>Coucou Léa, tu m'avais parlé du sérum la dernière fois. J'ai des échantillons cette semaine, tu veux que je t'en garde un ?</p></div>
<div class="tpl"><small>Cliente à réveiller (plusieurs mois sans nouvelles)</small><p>Coucou Inès, ça fait un moment ! Je pensais à toi en préparant mes commandes. Tout va bien de ton côté ?</p></div>
<div class="tpl"><small>Promo ciblée</small><p>Coucou Marie ! Comme tu utilises le shampoing, je préfère te prévenir : il est en promo jusqu'à dimanche. Je t'en mets un de côté ?</p></div>
<div class="tpl"><small>Demande de recommandation</small><p>Merci encore pour ta fidélité Claire ! Tu connais quelqu'un autour de toi qui pourrait aimer ces produits ? Je lui offrirai un petit échantillon de ta part.</p></div>
<div class="tpl"><small>Après un « pas maintenant »</small><p>Pas de souci Paul, je note ! Je te refais signe dans quelques semaines, ça te va ?</p></div>
<p class="note">Adaptez toujours le message à votre façon de parler : un message qui vous ressemble fonctionne mieux qu'un texte parfait.</p>
<h2 id="pas">Quand elle ne répond pas</h2>
<p>Pas de réponse ne veut pas dire non. Attendez quelques jours, puis une seule relance douce, sur un autre sujet (une nouveauté, un conseil). Si toujours rien, notez-la « à réveiller » et revenez vers elle plus tard. Recharge prévoit ce rythme et change le message à chaque fois.</p>
{cta("Recharge vous dit qui relancer chaque matin", "La date est calculée pour chaque produit, le message est prêt, vous l'envoyez sur WhatsApp en un appui.", "/app/", "Ouvrir l'appli")}
""",
 [("À quelle fréquence relancer une cliente ?", "Au rythme de ses produits : quelques jours avant la fin de chaque produit. Entre deux, un message utile de temps en temps (conseil, nouveauté) suffit."),
  ("Faut-il relancer par SMS ou WhatsApp ?", "Par le canal où elle vous répond d'habitude. Beaucoup de vendeuses et vendeurs à domicile utilisent WhatsApp, mais le SMS reste efficace pour les personnes qui ne l'ont pas."),
  ("Comment ne pas paraître insistante ?", "Commencez par prendre des nouvelles, citez son produit, posez une question simple et laissez-lui le choix. Un seul message, puis une seule relance si elle ne répond pas."),
  ("Peut-on automatiser les relances ?", "Recharge calcule quand relancer et prépare le message, mais c'est vous qui l'envoyez : vos clients reçoivent un message de vous, pas d'un robot.")],
 ["fichier-clients-vdi", "trouver-des-clients-vente-a-domicile", "outil-vdi"])

# 5 ─ Fichier clients VDI
page("fichier-clients-vdi", "Fichier clients VDI : comment l'organiser (et quitter Excel) · Recharge",
 "Votre fichier clients VDI, <em>enfin à jour.</em>",
 "Comment organiser son fichier clients en vente à domicile : les informations à garder, celles à éviter, les règles de confidentialité, et comment passer du carnet ou d'Excel à un outil qui relance pour vous.",
 "Fichier clients VDI",
 f"""
<p class="lead">Un carnet qui se perd, un Excel jamais à jour, des contacts éparpillés entre WhatsApp et Instagram… Votre fichier clients est votre premier capital. Voici comment l'organiser simplement.</p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#garder">Les informations à garder</a></li><li><a href="#eviter">Ce qu'il vaut mieux ne pas noter</a></li><li><a href="#regles">Confidentialité : les bons réflexes</a></li><li><a href="#passer">Passer du carnet à Recharge</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="garder">Les informations à garder</h2>
<table><tr><th>Information</th><th>Pourquoi</th></tr>
<tr><td>Prénom et nom</td><td>Pour personnaliser chaque message.</td></tr>
<tr><td>Téléphone (ou compte Instagram)</td><td>Pour la contacter là où elle répond.</td></tr>
<tr><td>Chaque commande : produit, quantité, date</td><td>C'est ce qui permet de savoir quand relancer.</td></tr>
<tr><td>Ses préférences et ses envies</td><td>« Peau sèche », « intéressée par le sérum » : pour proposer juste.</td></tr>
<tr><td>Qui vous l'a présentée</td><td>Pour remercier et suivre vos recommandations.</td></tr></table>
<h2 id="eviter">Ce qu'il vaut mieux ne pas noter</h2>
<p>Restez sur ce qui sert à la vente et au conseil. Évitez les informations sensibles qui n'ont rien à y faire, comme des détails de santé précis : notez plutôt un besoin (« cherche un soin apaisant ») qu'un diagnostic.</p>
<h2 id="regles">Confidentialité : les bons réflexes</h2>
<ul><li>Ne gardez que ce qui est utile, et rien de plus.</li><li>Si une personne vous demande de ne plus la contacter, respectez-le (dans Recharge : « Ne plus contacter cette personne »).</li><li>Votre fichier vous appartient : ne le confiez pas sans l'accord des personnes concernées.</li><li>Pour les règles complètes sur les données personnelles, la référence en France est la CNIL (cnil.fr).</li></ul>
<h2 id="passer">Passer du carnet ou d'Excel à Recharge</h2>
<ol><li><strong>Prenez vos pages de carnet en photo</strong>, ou envoyez votre fichier Excel ou une capture de votre back-office : Recharge lit tout, même écrit à la main (offre Pro).</li><li><strong>Vérifiez ce qui a été lu</strong>, en un coup d'œil.</li><li><strong>Choisissez vos produits</strong> dans le catalogue, avec leur durée.</li><li>Dès le lendemain, Recharge vous dit qui relancer.</li></ol>
<div class="box"><b>Vos clients restent à vous</b><p>Ils ne sont jamais visibles par votre équipe ni par votre marque. Vous pouvez les exporter en PDF ou Excel quand vous voulez, et si vous arrêtez Recharge, vous les gardez.</p></div>
{cta("Récupérez votre fichier en quelques minutes", "Une photo du carnet suffit pour commencer.", "/app/", "Ouvrir l'appli")}
""",
 [("Excel suffit-il pour un fichier clients VDI ?", "Pour garder une liste, oui. Mais Excel ne calcule pas quand relancer et ne prépare pas les messages : il faut y penser soi-même, chaque jour."),
  ("Comment récupérer mes clients écrits à la main ?", "Avec Recharge (offre Pro), vous prenez vos pages en photo : les noms, produits et dates sont lus automatiquement, puis vous vérifiez."),
  ("Mon fichier clients appartient-il à ma marque ?", "Dans Recharge, vos clients restent à vous : ils ne sont partagés ni avec votre marque, ni avec votre équipe."),
  ("Que se passe-t-il si j'arrête Recharge ?", "Avant de fermer votre compte, vous gardez vos clients (PDF ou Excel) ou les transmettez à la personne qui reprend le suivi. Rien n'est supprimé sans que vous les ayez gardés.")],
 ["crm-vdi", "relancer-ses-clientes", "logiciel-vente-a-domicile"])

# 6 ─ Trouver des clients
page("trouver-des-clients-vente-a-domicile", "Comment trouver des clients en vente à domicile : 12 pistes · Recharge",
 "Trouver des clients en vente à domicile : <em>12 pistes concrètes.</em>",
 "Comment trouver de nouveaux clients en vente à domicile : recommandations, liste de noms, réseaux sociaux, commerces partenaires, ateliers… 12 pistes concrètes et les règles à respecter.",
 "Trouver des clients",
 f"""
<p class="lead">Trouver des clients ne demande pas de démarcher des inconnus toute la journée. Les meilleures pistes sont souvent déjà autour de vous. Voici 12 idées, de la plus chaude à la plus froide.</p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#chaud">Le marché chaud : vos proches et vos clients</a></li><li><a href="#tiede">Le marché tiède : les connaissances</a></li><li><a href="#froid">Le marché froid : ceux qui ne vous connaissent pas encore</a></li><li><a href="#regles">Les règles à respecter</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="chaud">Le marché chaud : vos proches et vos clients</h2>
<h3>1. Demander des recommandations</h3><p>Une cliente contente est votre meilleure ambassadrice. Demandez-lui simplement si elle connaît quelqu'un que vos produits pourraient aider, au bon moment : juste après un compliment ou une recommande.</p>
<h3>2. Faire sa liste de noms</h3><p>Famille, amis, collègues, voisins, parents de l'école, sport, coiffeur… Écrire 100 noms de A à Z fait souvent ressortir des personnes auxquelles on n'avait pas pensé. Classez ensuite : à qui en parler en premier ?</p>
<h3>3. Réveiller les anciennes clientes</h3><p>Une personne qui a déjà acheté et n'a plus commandé depuis quelques mois est plus facile à reconquérir qu'une inconnue. Un message pour prendre des nouvelles suffit souvent.</p>
<h3>4. Faire essayer</h3><p>Un échantillon, une démonstration, un atelier : on achète plus facilement ce qu'on a testé.</p>
<h2 id="tiede">Le marché tiède : les connaissances</h2>
<h3>5. Les ateliers et réunions</h3><p>Une hôtesse invite ses amies : chaque invitée est une cliente possible, et une future hôtesse.</p>
<h3>6. Les mises en relation</h3><p>« Tu connais quelqu'un qui… ? » Demandez à votre entourage de vous présenter, plutôt que de contacter quelqu'un à froid.</p>
<h3>7. Les groupes et associations</h3><p>Associations, clubs de sport, groupes de quartier : participez d'abord, proposez ensuite.</p>
<h3>8. Les marchés, salons et événements</h3><p>Un stand sur un marché de Noël ou un salon bien-être fait rencontrer beaucoup de monde en peu de temps. Notez chaque contact intéressé, avec son accord.</p>
<h2 id="froid">Le marché froid : ceux qui ne vous connaissent pas encore</h2>
<h3>9. Publier régulièrement sur les réseaux</h3><p>Un conseil utile, un moment de votre vie, un avis client (avec son accord), une invitation. Les personnes intéressées viennent à vous en message privé.</p>
<h3>10. Les commerces partenaires</h3><p>Coiffeuse, esthéticienne, salle de sport, fleuriste : un partenariat gagnant-gagnant (échantillons, remise pour ses clientes) vous fait connaître.</p>
<h3>11. Les nouveaux arrivants</h3><p>Les personnes qui viennent d'emménager cherchent des adresses et des contacts. Les groupes d'accueil de votre ville sont une bonne porte d'entrée.</p>
<h3>12. LinkedIn et les comités d'entreprise</h3><p>Sans vendre directement : partagez votre activité, proposez un atelier ou une vente privée à un CSE.</p>
<h2 id="regles">Les règles à respecter</h2>
<ul><li><strong>Pas d'email ni de SMS commercial à une personne qui ne vous l'a pas autorisé.</strong> En France, la prospection commerciale par email ou SMS auprès de particuliers demande leur accord préalable (voir cnil.fr).</li><li><strong>Démarchage téléphonique</strong> de personnes que vous ne connaissez pas : vérifiez les règles en vigueur et la liste d'opposition Bloctel.</li><li><strong>Pas de promesse de revenus ni de promesse de santé</strong> dans vos publications.</li><li><strong>Pas d'avis client publié sans son accord</strong>, ni de visuels de la marque sans autorisation.</li></ul>
<div class="box"><b>Dans Recharge</b><p>Le parcours « Trouver plus » vous guide en 7 étapes : recommandations, liste de noms, contacts tièdes, contacts froids, communication. Chaque personne notée devient un prospect, avec sa prochaine relance.</p></div>
{cta("Ne perdez plus un contact", "Chaque rencontre notée en 10 secondes, relancée au bon moment.", "/app/", "Ouvrir l'appli")}
""",
 [("Quelle est la meilleure façon de trouver des clients en vente à domicile ?", "La recommandation : une cliente satisfaite qui vous présente quelqu'un. C'est la piste la plus chaude, et souvent la moins exploitée."),
  ("Peut-on prospecter sur Instagram et Facebook ?", "Oui, en publiant du contenu utile et en répondant aux personnes qui viennent vers vous. Évitez d'envoyer le même message commercial à des inconnus."),
  ("Comment faire sa liste de noms ?", "Notez toutes les personnes que vous connaissez, de A à Z, sans trier. Classez ensuite en chaud, tiède et froid, et commencez par les plus chaudes. Recharge propose 20 catégories pour vous aider."),
  ("Combien de nouveaux contacts par semaine ?", "Mieux vaut un petit rythme tenu chaque jour qu'un gros effort ponctuel. Quelques nouveaux contacts par semaine, bien suivis, valent plus qu'une longue liste jamais relancée.")],
 ["relancer-ses-clientes", "animer-equipe-vdi", "outil-vdi"])

# 7 ─ Animer son équipe
page("animer-equipe-vdi", "Animer son équipe VDI : suivre, accompagner, motiver · Recharge",
 "Animer son équipe VDI <em>sans y passer ses soirées.</em>",
 "Comment animer et suivre son équipe en vente directe : les indicateurs à regarder, qui accompagner en priorité, les défis, les réunions, et un outil d'équipe qui respecte les clients de chacun.",
 "Animer son équipe VDI",
 f"""
<p class="lead">Quand on développe une équipe en vente directe, le plus dur n'est pas de recruter : c'est d'aider chaque personne à démarrer et à tenir dans la durée. Voici une méthode simple.</p>
<div class="toc"><b>Sur cette page</b><ol><li><a href="#voir">Voir qui avance, chaque jour</a></li><li><a href="#prio">Qui accompagner en priorité</a></li><li><a href="#motiver">Motiver sans pression</a></li><li><a href="#demarrer">Les 30 premiers jours d'une nouvelle recrue</a></li><li><a href="#faq">Questions fréquentes</a></li></ol></div>
<h2 id="voir">Voir qui avance, chaque jour</h2>
<p>Pas besoin de demander à chacun ses chiffres sur le groupe WhatsApp. Quelques indicateurs suffisent :</p>
<ul><li>Le plan du jour fait ou non (relances, prospection).</li><li>Les relances et nouveaux contacts sur 7 jours.</li><li>Les ventes et le chiffre d'affaires du mois.</li><li>La régularité : combien de jours actifs sur la période.</li></ul>
<p>Dans Recharge, ces chiffres remontent tout seuls pour les responsables. <strong>Les clients de chacun, eux, ne sont jamais visibles</strong> : seule l'activité l'est.</p>
<h2 id="prio">Qui accompagner en priorité</h2>
<table><tr><th>Situation</th><th>Ce qu'on fait</th></tr>
<tr><td>N'a pas encore démarré</td><td>Un point de 15 minutes pour faire sa liste de noms et ses 3 premiers messages.</td></tr>
<tr><td>Décroche (plus d'activité depuis plusieurs jours)</td><td>Un message bienveillant, sans reproche : « Comment ça va en ce moment ? »</td></tr>
<tr><td>Irrégulier</td><td>Réduire l'objectif : un plan court terminé motive plus qu'un plan long abandonné.</td></tr>
<tr><td>Avance bien</td><td>Le féliciter, et l'aider à transmettre à son tour.</td></tr></table>
<p>Recharge classe vos partenaires en « Urgent », « Cette semaine » et « À surveiller », avec la raison chiffrée et une action en un appui : lui écrire, prévoir un point, préparer l'échange avec le coach.</p>
<h2 id="motiver">Motiver sans pression</h2>
<ul><li><strong>Célébrer les petites victoires</strong> : un premier client, une semaine complète.</li><li><strong>Des défis d'équipe</strong> sur l'activité (relances, prospection), jamais sur le chiffre d'affaires seul.</li><li><strong>Un podium de la régularité</strong>, visible par toute l'équipe.</li><li><strong>Des points individuels réguliers</strong>, plutôt que de longues réunions.</li></ul>
<h2 id="demarrer">Les 30 premiers jours d'une nouvelle recrue</h2>
<ol><li><strong>Semaine 1</strong> : liste de noms, premiers messages, premières ventes à l'entourage proche.</li><li><strong>Semaine 2</strong> : premières relances, première demande de recommandation.</li><li><strong>Semaine 3</strong> : premier atelier ou première publication.</li><li><strong>Semaine 4</strong> : bilan ensemble, et objectifs simples pour le mois suivant.</li></ol>
<div class="box"><b>Recharge en équipe</b><p>Un lien d'équipe pour inviter, l'organigramme de votre réseau, le tableau de bord du jour, les défis, et 25 % de ce que paie chaque personne que vous recommandez (selon les conditions du programme). <a href="/equipe/">Découvrir l'offre Équipe</a>.</p></div>
{cta("Pilotez votre équipe d'un coup d'œil", "Qui avance, qui accompagner, et le prochain geste à faire.", "/equipe/", "Voir Recharge en équipe")}
""",
 [("Mon équipe voit-elle mes clients ?", "Non. Dans Recharge, les clients restent privés. Les responsables voient seulement des chiffres d'activité."),
  ("Combien de temps par jour pour animer une équipe ?", "Avec un tableau de bord qui vous dit qui accompagner, quelques minutes suffisent pour repérer les bonnes personnes ; le temps se passe ensuite en vrais échanges."),
  ("Comment motiver une personne qui décroche ?", "Prendre des nouvelles avant de parler chiffres, réduire l'objectif à un petit pas, et célébrer le premier pas fait."),
  ("Combien coûte Recharge pour une équipe ?", "L'offre Équipe est à 14,90 € par mois et par personne, avec un prix fondateur pour les 20 premières équipes. Sans engagement.")],
 ["trouver-des-clients-vente-a-domicile", "outil-vdi", "relancer-ses-clientes"])

# 8 ─ Sommaire des guides
hub_links = "".join(f'<a href="/{s}/">{t}<small>{d}</small></a>' for s, (t, d) in REL.items())
page("guides", "Guides pour VDI : relancer, trouver des clients, animer son équipe · Recharge",
 "Les guides <em>des VDI.</em>",
 "Guides pratiques pour vendeuses et vendeurs à domicile : relancer ses clientes, organiser son fichier clients, trouver des clients, animer son équipe, choisir son outil VDI.",
 "Guides",
 f"""
<p class="lead">Des guides courts et concrets pour vendre plus sereinement en vente directe. Gratuits, sans inscription.</p>
<h2>Développer ses ventes</h2>
<div class="rel"><a href="/relancer-ses-clientes/">Relancer ses clientes<small>Quand, comment, et 8 messages prêts</small></a><a href="/trouver-des-clients-vente-a-domicile/">Trouver des clients<small>12 pistes concrètes en vente à domicile</small></a><a href="/fichier-clients-vdi/">Fichier clients VDI<small>Quitter Excel et le carnet</small></a></div>
<h2>Développer son équipe</h2>
<div class="rel"><a href="/animer-equipe-vdi/">Animer son équipe VDI<small>Suivre, accompagner, motiver sans s'épuiser</small></a><a href="/equipe/">Recharge en équipe<small>L'offre pour les responsables</small></a></div>
<h2>Choisir son outil</h2>
<div class="rel"><a href="/outil-vdi/">Outil VDI<small>L'appli pour suivre, relancer et développer</small></a><a href="/logiciel-vente-a-domicile/">Logiciel de vente à domicile<small>Ce qu'il doit faire, et ce qui est en trop</small></a><a href="/crm-vdi/">CRM pour VDI<small>Un suivi clients pensé pour la vente directe</small></a></div>
{cta("Combien de ventes vous échappent ?", "L'analyse gratuite estime en 2 minutes ce que des relances au bon moment pourraient vous rapporter.")}
""",
 [], [], kind="CollectionPage")


def build(p):
    url = f"{BASE}/{p['slug']}/"
    t, d = html.escape(p["title"], quote=True), html.escape(p["desc"], quote=True)
    h = head
    h = re.sub(r"<title>.*?</title>", f"<title>{html.escape(p['title'])}</title>", h)
    h = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + d, h)
    h = re.sub(r'(<link rel="canonical" href=")[^"]*', lambda m: m.group(1) + url, h)
    h = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + url, h)
    h = re.sub(r'(<meta property="og:type" content=")[^"]*', lambda m: m.group(1) + ("article" if p["kind"] == "Article" else "website"), h)
    for k in ("og:title", "twitter:title"):
        attr = "property" if k.startswith("og") else "name"
        h = re.sub(rf'(<meta {attr}="{k}" content=")[^"]*', lambda m: m.group(1) + t, h)
    for k in ("og:description", "twitter:description"):
        attr = "property" if k.startswith("og") else "name"
        h = re.sub(rf'(<meta {attr}="{k}" content=")[^"]*', lambda m: m.group(1) + d, h)
    plain_h1 = re.sub(r"<[^>]+>", "", p["h1"])
    graph = [{"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Accueil", "item": BASE + "/"},
        *([{"@type": "ListItem", "position": 2, "name": "Guides", "item": BASE + "/guides/"}] if p["slug"] != "guides" else []),
        {"@type": "ListItem", "position": 3 if p["slug"] != "guides" else 2, "name": p["crumb"], "item": url}]}]
    if p["kind"] == "Article":
        graph.append({"@type": "Article", "headline": plain_h1, "description": p["desc"], "inLanguage": "fr-FR", "mainEntityOfPage": url,
                      "datePublished": "2026-12-16", "dateModified": "2026-12-16", "image": BASE + "/og-image.jpg",
                      "author": {"@type": "Organization", "name": "Recharge", "url": BASE + "/"},
                      "publisher": {"@type": "Organization", "name": "Recharge", "logo": {"@type": "ImageObject", "url": BASE + "/apple-touch-icon.png"}}})
    elif p["kind"] == "SoftwareApplication":
        graph.append({"@type": "SoftwareApplication", "name": "Recharge", "url": BASE + "/", "applicationCategory": "BusinessApplication",
                      "operatingSystem": "iOS, Android, Web", "inLanguage": "fr-FR", "description": p["desc"],
                      "offers": {"@type": "AggregateOffer", "priceCurrency": "EUR", "lowPrice": "9.90", "highPrice": "19.90", "offerCount": "3"}})
    else:
        graph.append({"@type": "CollectionPage", "name": plain_h1, "description": p["desc"], "url": url, "inLanguage": "fr-FR"})
    if p["faq"]:
        graph.append({"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]]})
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace("</", "<\\/")
    h += f'<link rel="stylesheet" href="/assets/guide.css?v=1">\n<script type="application/ld+json">{ld}</script>\n'
    crumb = f'<a href="/">Accueil</a> › ' + (f'<a href="/guides/">Guides</a> › ' if p["slug"] != "guides" else "") + html.escape(p["crumb"])
    faq = ""
    if p["faq"]:
        faq = '<h2 id="faq">Questions fréquentes</h2>' + "".join(f"<details><summary>{html.escape(q)}</summary><p>{html.escape(a)}</p></details>" for q, a in p["faq"])
    rel = ""
    if p["related"]:
        rel = '<h2>À lire aussi</h2><div class="rel">' + "".join(f'<a href="/{s}/">{REL[s][0]}<small>{REL[s][1]}</small></a>' for s in p["related"]) + f'<a href="/guides/">Tous les guides<small>Relancer, trouver, fidéliser, animer</small></a></div>'
    main = f"""<main id="top">
<section class="phero" style="padding-bottom:10px"><div class="wrap legal guide">
  <span class="crumb">{crumb}</span>
  <h1>{p['h1']}</h1>
</div></section>
<section class="block" style="padding-top:0"><div class="wrap legal guide">
{p['body']}
{faq}
{rel}
<p class="note" style="margin-top:28px">Mis à jour le 16 décembre 2026 · Recharge, l'appli des vendeuses et vendeurs à domicile.</p>
</div></section>
{final}"""
    return h + "</head>\n" + body_top + main + tail

for p in PAGES:
    d = f"{ROOT}/{p['slug']}"
    os.makedirs(d, exist_ok=True)
    open(f"{d}/index.html", "w", encoding="utf-8").write(build(p))
    print("ok", p["slug"], len(re.sub(r"<[^>]+>", " ", p["body"]).split()), "mots")
