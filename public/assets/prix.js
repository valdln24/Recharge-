/* Recharge · prix du site, lus dans la source unique /pricing.json (jamais écrits en dur dans les pages).
   Dans une page : <b data-prix="pro.month"></b> affiche « 12,90 € » ; <span data-prix="founder.label"></span> affiche le texte.
   Clés : tiers (pro, equipe) : month, year, founderMonth, founderYear (montants) ; free.maxClients, trialDays,
   founder.slots, founder.label, founder.terms, referral.label, example.monthGain…
   L'offre fondateur s'affiche (éléments [data-fondateur]) tant que le serveur la dit ouverte ;
   sinon ce sont les éléments [data-sans-fondateur] qui s'affichent. */
(function () {
  var eur = function (c) { c = +c || 0; return (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " €"; };
  var get = function (d, path) {
    var parts = path.split("."), v = d;
    if (d.tiers && d.tiers[parts[0]]) v = d.tiers;
    for (var i = 0; i < parts.length; i++) { if (v == null) return null; v = v[parts[i]]; }
    return v;
  };
  var isMoney = function (path) { return /(^|\.)(month|year|founderMonth|founderYear|ambassadorMonth|ambassadorYear|monthGain)$/.test(path); };
  function fill(d, root) {
    (root || document).querySelectorAll("[data-prix]").forEach(function (el) {
      var k = el.getAttribute("data-prix"), v = k === "ratio.pro" ? Math.round(d.example.monthGain / d.tiers.pro.month) : get(d, k);   /* « X fois le prix » : gain d'exemple / prix mensuel du Pro */
      if (v == null) return;
      el.textContent = isMoney(k) ? eur(v) : String(v);
    });
  }
  function founderVisible(open) {
    document.querySelectorAll("[data-fondateur]").forEach(function (el) { el.hidden = !open; });
    document.querySelectorAll("[data-sans-fondateur]").forEach(function (el) { el.hidden = open; });
  }
  var ready = fetch("/pricing.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) {
    window.RechargePrix.data = d; fill(d);
    var until = new Date(d.founder.until + "T23:59:59");
    founderVisible(Date.now() <= until.getTime());
    fetch("/api/offers").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && typeof j.founderOpen === "boolean") founderVisible(j.founderOpen); }).catch(function () {});
    return d;
  });
  window.RechargePrix = { eur: eur, ready: ready, fill: fill, data: null };
})();
