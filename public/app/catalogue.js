/* Catalogues de produits par univers (vente à domicile).
   Noms génériques, jamais de marque. Durées = estimations de Recharge (à vérifier par la personne), en jours.
   Aucun prix : chacun met le sien. Veille du 16/12/2026 : univers les plus représentés en vente directe en France
   (bien-être et nutrition, cosmétique, maison et entretien, cuisine, bijoux et mode, parfums et bougies, enfants). */
(function (g) {
  const N = (s) => s.trim().split("\n").map(l => l.trim()).filter(Boolean).map(l => { const [n, d] = l.split("|"); return [n.trim(), +d || 30]; });
  g.CATALOGUE = [
    { k: "soin", label: "Cosmétiques et soins", cats: ["soin"], groups: [
      ["Visage", N(`
        Nettoyant visage|60
        Eau micellaire|60
        Lait démaquillant|60
        Démaquillant yeux|60
        Lotion tonique|60
        Gommage visage|60
        Masque visage|45
        Masque à l'argile|45
        Sérum hydratant|45
        Sérum anti-âge|45
        Sérum vitamine C|45
        Sérum à l'acide hyaluronique|45
        Crème de jour|45
        Crème de nuit|45
        Crème hydratante|45
        Crème anti-âge|45
        Crème peaux sensibles|45
        Crème matifiante|45
        Contour des yeux|60
        Patchs yeux|30
        Huile visage|60
        Baume lèvres|60
        Gommage lèvres|90
        Brume visage|45
        Crème teintée|60
        Soin anti-imperfections|45`)],
      ["Corps", N(`
        Gel douche|30
        Crème de douche|30
        Savon solide|45
        Gommage corps|60
        Lait corps|45
        Crème corps|45
        Beurre corporel|60
        Huile sèche|60
        Huile de massage|45
        Soin minceur|30
        Soin raffermissant|30
        Crème vergetures|30
        Déodorant|45
        Déodorant solide|60
        Gel aloe vera|30
        Brume corps|60
        Crème pieds|60
        Crème mains|45
        Gel mains|30
        Soin des ongles|90
        Gel jambes légères|30
        Baume chauffant|60
        Gel froid récupération|60
        Lingettes nettoyantes|30`)],
      ["Maquillage", N(`
        Fond de teint|90
        Base de teint|90
        Correcteur|120
        Poudre|120
        Blush|180
        Poudre bronzante|180
        Highlighter|180
        Mascara|90
        Eye-liner|120
        Crayon yeux|120
        Palette fards à paupières|180
        Crayon sourcils|120
        Gel sourcils|120
        Rouge à lèvres|180
        Rouge à lèvres liquide|180
        Gloss|120
        Crayon lèvres|180
        Vernis à ongles|120
        Dissolvant|90
        Spray fixateur|90
        Pinceaux de maquillage|365
        Éponge de maquillage|60`)],
      ["Cheveux", N(`
        Shampoing|60
        Shampoing sec|60
        Shampoing solide|90
        Après-shampoing|60
        Masque cheveux|60
        Huile cheveux|90
        Soin sans rinçage|60
        Sérum cheveux|60
        Spray protecteur de chaleur|90
        Laque|90
        Gel coiffant|90
        Cire coiffante|90
        Soin antichute|30
        Soin cuir chevelu|60
        Coloration|45
        Shampoing déjaunisseur|60`)],
      ["Homme", N(`
        Gel à raser|45
        Mousse à raser|45
        Après-rasage|60
        Huile à barbe|60
        Baume à barbe|60
        Shampoing barbe|60
        Soin visage homme|45
        Déodorant homme|45
        Gel douche homme|30`)],
      ["Solaire", N(`
        Crème solaire visage|60
        Lait solaire corps|45
        Spray solaire|45
        Après-soleil|45
        Autobronzant|45
        Huile bronzante|60
        Stick solaire lèvres|90`)],
      ["Bébé et enfant", N(`
        Gel lavant bébé|30
        Liniment|30
        Crème change|30
        Lait hydratant bébé|45
        Huile de massage bébé|60
        Shampoing enfant|60
        Dentifrice enfant|45`)],
      ["Hygiène bucco-dentaire", N(`
        Dentifrice|45
        Dentifrice blancheur|45
        Bain de bouche|30
        Gel dentaire à l'aloe|45
        Spray haleine fraîche|30`)],
      ["Coffrets", N(`
        Coffret soin visage|90
        Coffret corps|90
        Coffret découverte|90
        Trousse de voyage|120`)]
    ] },
    { k: "bien", label: "Bien-être et nutrition", cats: ["bien"], groups: [
      ["Compléments", N(`
        Multivitamines|30
        Vitamine C|30
        Vitamine D|30
        Magnésium|30
        Zinc|30
        Fer|30
        Oméga 3|30
        Probiotiques|30
        Collagène|30
        Complément cheveux et ongles|30
        Complément sommeil|30
        Complément anti-stress|30
        Complément immunité|30
        Complément articulations|30
        Complément énergie|30
        Complément détox|21
        Complément digestion|30
        Complément circulation|30
        Complément ménopause|30
        Complément mémoire et concentration|30
        Complément vue|30
        Antioxydants|30
        Spiruline|30
        Curcuma|30
        Ginseng|30
        Gelée royale|20
        Propolis|30
        Levure de bière|30
        Complément minceur|30
        Fibres|30`)],
      ["Nutrition", N(`
        Repas minceur en shake|30
        Shake protéiné|30
        Protéines en poudre|30
        Barres protéinées|15
        Soupe minceur|15
        Thé détox|30
        Infusion bien-être|30
        Infusion sommeil|30
        Boisson énergisante en poudre|30
        Boisson à l'aloe vera|30
        Jus de plantes|30
        Collation saine|15
        Programme minceur 9 jours|9
        Programme nutrition 30 jours|30
        Café santé|30
        Chocolat protéiné|30`)],
      ["Sport", N(`
        Boisson de l'effort|30
        Récupération après l'effort|30
        Électrolytes|30
        Créatine|30
        Acides aminés|30
        Gel de récupération musculaire|45`)],
      ["Aromathérapie et plantes", N(`
        Huile essentielle lavande|90
        Huile essentielle tea tree|90
        Huile essentielle eucalyptus|90
        Huile essentielle menthe poivrée|90
        Huile essentielle citron|90
        Huile essentielle ravintsara|90
        Synergie d'huiles essentielles|60
        Roll-on bien-être|60
        Roll-on sommeil|60
        Roll-on respiration|60
        Huile végétale|90
        Spray assainissant|60
        Spray sommeil|60
        Diffuseur d'huiles essentielles|365
        Fleurs de Bach|30
        Hydrolat|60
        Bourgeons (gemmothérapie)|30
        Baume du tigre et baumes à masser|90`)],
      ["Produits de la ruche", N(`
        Miel|45
        Pollen|30
        Propolis en spray|30
        Baume à la propolis|60`)]
    ] },
    { k: "maison", label: "Maison et entretien", cats: ["maison"], groups: [
      ["Nettoyage", N(`
        Nettoyant multi-usage|45
        Nettoyant concentré|90
        Nettoyant vitres|60
        Nettoyant salle de bain|45
        Anticalcaire|45
        Nettoyant WC|30
        Gel WC|30
        Nettoyant cuisine dégraissant|45
        Nettoyant four|90
        Nettoyant plaque vitrocéramique|90
        Nettoyant inox|90
        Nettoyant sols|45
        Savon noir|60
        Pâte nettoyante|120
        Crème à récurer|60
        Désinfectant|45
        Nettoyant canapé et textiles|90
        Nettoyant cuir|120
        Entretien du bois|120
        Détachant|60
        Déboucheur|90
        Vinaigre ménager|60
        Bicarbonate|90
        Percarbonate|90`)],
      ["Vaisselle", N(`
        Liquide vaisselle|30
        Tablettes lave-vaisselle|30
        Poudre lave-vaisselle|45
        Liquide de rinçage|60
        Sel régénérant|90
        Nettoyant lave-vaisselle|90`)],
      ["Linge", N(`
        Lessive liquide|30
        Lessive en poudre|45
        Lessive capsules|30
        Lessive linge délicat|60
        Lessive écologique|30
        Assouplissant|30
        Parfum de linge|45
        Détachant avant lavage|60
        Feuilles anti-décoloration|30
        Nettoyant machine à laver|60
        Spray repassage|90`)],
      ["Microfibre et accessoires", N(`
        Lavette microfibre|180
        Chiffon vitres|180
        Gant de ménage|180
        Serpillière microfibre|180
        Balai et franges|365
        Éponge|30
        Éponge lavable|90
        Brosse vaisselle|90
        Kit de ménage|365
        Raclette|365`)],
      ["Air, eau et linge de maison", N(`
        Parfum d'intérieur en spray|45
        Désodorisant textile|45
        Absorbeur d'odeurs|60
        Absorbeur d'humidité|60
        Recharge absorbeur d'humidité|60
        Filtre à eau|60
        Carafe filtrante|365
        Purificateur d'air|365
        Filtre de purificateur|180
        Insecticide naturel|90
        Antimites|90`)],
      ["Animaux", N(`
        Shampoing chien et chat|60
        Spray anti-puces|30
        Nettoyant oreilles animaux|60
        Neutralisant d'odeurs animaux|45
        Complément animaux|30
        Friandises|20`)]
    ] },
    { k: "cuisine", label: "Cuisine et art de la table", cats: ["cuisine"], groups: [
      ["Conservation", N(`
        Boîtes de conservation|365
        Boîtes hermétiques|365
        Boîtes congélation|365
        Bocaux|365
        Boîte à pain|365
        Gourde|365
        Bouteille isotherme|365
        Lunch box|365
        Couvercles extensibles|365
        Emballages alimentaires réutilisables|180
        Sachets de congélation réutilisables|180`)],
      ["Préparation", N(`
        Saladier|365
        Bols mélangeurs|365
        Couteaux de cuisine|365
        Planche à découper|365
        Éplucheur|365
        Râpe|365
        Mandoline|365
        Hachoir manuel|365
        Essoreuse à salade|365
        Presse-agrumes|365
        Fouet|365
        Spatules|365
        Verre doseur|365
        Balance de cuisine|365
        Robot multifonction|730
        Accessoires de robot|365
        Mixeur plongeant|730
        Blender|730
        Tire-bouchon|365`)],
      ["Cuisson", N(`
        Poêle|365
        Casserole|365
        Faitout|365
        Cocotte|730
        Wok|365
        Autocuiseur|730
        Moules à gâteau|365
        Moules en silicone|365
        Plat à four|365
        Tapis de cuisson|365
        Plaque de cuisson micro-ondes|365
        Cuit-vapeur|730
        Moule à cake|365
        Thermomètre de cuisine|365`)],
      ["Épicerie fine", N(`
        Épices|60
        Mélanges d'épices|60
        Sel aromatisé|90
        Huile d'olive|45
        Vinaigre balsamique|90
        Sauces et condiments|45
        Bouillon|45
        Préparation pour dessert|30
        Préparation pour pain|30
        Thé|30
        Infusion|30
        Café|30
        Chocolat|30
        Confiture|30
        Pâte à tartiner|30
        Biscuits|15
        Apéritifs salés|15
        Vin|30
        Coffret gourmand|90`)],
      ["Art de la table", N(`
        Vaisselle|730
        Verres|730
        Couverts|730
        Nappe|730
        Sets de table|365
        Plateau de service|730
        Mug|365
        Théière|730`)]
    ] },
    { k: "parfum", label: "Parfums, bougies et ambiance", cats: ["parfum"], groups: [
      ["Parfums", N(`
        Eau de parfum femme|120
        Eau de parfum homme|120
        Eau de toilette femme|90
        Eau de toilette homme|90
        Parfum mixte|120
        Parfum enfant|120
        Extrait de parfum|180
        Parfum format voyage|60
        Coffret parfum|120
        Brume parfumée corps|60
        Brume parfumée cheveux|60
        Parfum solide|120
        Lait parfumé|60
        Gel douche parfumé|30
        Recharge de parfum|120
        Eau de Cologne|90
        Déodorant parfumé|45
        Savon parfumé|45
        Crème mains parfumée|45
        Huile parfumée corps|60
        Échantillons de parfum|30
        Vaporisateur de sac|365
        Coffret duo parfum|120`)],
      ["Bougies", N(`
        Bougie parfumée|45
        Grande bougie parfumée|90
        Bougie en verre|45
        Bougie de massage|45
        Bougie chauffe-plat|30
        Bougie pilier|60
        Bougie de saison|45
        Coffret de bougies|90
        Fondants parfumés|30
        Brûle-parfum|365
        Mèches et éteignoir|365`)],
      ["Ambiance", N(`
        Diffuseur à bâtonnets|60
        Recharge pour diffuseur|60
        Spray d'ambiance|45
        Parfum d'intérieur|45
        Diffuseur électrique|365
        Recharge diffuseur électrique|45
        Encens|30
        Pot-pourri|90
        Sachets parfumés|90
        Parfum de voiture|45
        Pierres parfumées|60
        Huile parfumée|60
        Photophore|730
        Lanterne|730
        Décoration de saison|365
        Coffret cadeau ambiance|120`)]
    ] },
    { k: "mode", label: "Bijoux, mode et accessoires", cats: ["mode"], groups: [
      ["Bijoux", N(`
        Collier|365
        Sautoir|365
        Pendentif|365
        Bracelet|365
        Bracelet jonc|365
        Bracelet personnalisé|365
        Boucles d'oreilles|365
        Créoles|365
        Bague|365
        Bague ajustable|365
        Chaîne de cheville|365
        Parure|365
        Montre|730
        Bijoux de cheveux|365
        Bijoux enfant|365
        Bijoux homme|365
        Charms|180
        Écrin à bijoux|730
        Produit d'entretien bijoux|180`)],
      ["Vêtements", N(`
        Robe|365
        Jupe|365
        Pantalon|365
        Jean|365
        Legging|180
        Tee-shirt|180
        Chemise|365
        Blouse|365
        Pull|365
        Gilet|365
        Veste|730
        Manteau|730
        Tenue de sport|180
        Pyjama|365
        Tenue d'intérieur|365`)],
      ["Lingerie", N(`
        Soutien-gorge|180
        Culotte|180
        Ensemble lingerie|180
        Body|365
        Nuisette|365
        Collants|60
        Chaussettes|180
        Lingerie de maintien|180
        Maillot de bain|365`)],
      ["Accessoires", N(`
        Sac à main|730
        Pochette|730
        Portefeuille|730
        Foulard|365
        Écharpe|730
        Ceinture|730
        Lunettes de soleil|730
        Chapeau|730
        Bonnet|365
        Gants|730
        Accessoires cheveux|180
        Trousse|365
        Chaussons|365
        Chaussures|365`)]
    ] },
    { k: "enfant", label: "Enfants, jeux et loisirs", cats: ["autre"], groups: [
      ["Vêtements enfant", N(`
        Body bébé|90
        Pyjama enfant|180
        Tee-shirt enfant|180
        Pantalon enfant|180
        Robe enfant|180
        Pull enfant|180
        Manteau enfant|365
        Chaussettes enfant|120
        Maillot de bain enfant|365`)],
      ["Jeux et éveil", N(`
        Jeu d'éveil|365
        Jeu de société|365
        Jeu éducatif|365
        Puzzle|365
        Jeu de construction|365
        Peluche|365
        Livre enfant|180
        Livre d'activités|90
        Jouet en bois|365
        Jeu de plein air|365
        Jeu de bain|365
        Jeu de cartes|365
        Instrument de musique enfant|365
        Sac à dos enfant|365
        Trousse scolaire|365
        Chaussons bébé|180`)],
      ["Loisirs créatifs", N(`
        Kit créatif|60
        Pâte à modeler|60
        Peinture|90
        Feutres et crayons|90
        Gommettes et autocollants|60
        Perles à bijoux|90
        Carnet de dessin|90
        Kit couture|180
        Kit scrapbooking|180
        Tampons|365`)],
      ["Puériculture", N(`
        Bavoirs|180
        Gigoteuse|365
        Couverture bébé|365
        Tapis d'éveil|365
        Doudou|365
        Couches lavables|365
        Lingettes lavables|180
        Vaisselle enfant|365
        Gourde enfant|365`)],
      ["Fête et cadeaux", N(`
        Carte cadeau|180
        Coffret naissance|365
        Décoration de fête|365
        Emballage cadeau|180
        Papeterie|180
        Agenda|365`)]
    ] }
  ];
})(typeof window !== "undefined" ? window : globalThis);
