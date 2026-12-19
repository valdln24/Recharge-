"use strict";
/* Accueil v3 : apparitions au défilement, cartes flottantes en parallaxe, cartes à faire glisser sur mobile, période des tarifs. */
(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* 1. Apparition en fondu */
  var els = document.querySelectorAll(".rv");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: .12, rootMargin: "0px 0px -6% 0px" });
    els.forEach(function (e) { io.observe(e); });
  } else els.forEach(function (e) { e.classList.add("in"); });
  /* 2. Téléphone et cartes flottantes qui glissent avec le défilement */
  var phone = document.querySelector(".h3stage .phone"), cards = document.querySelectorAll(".fcard[data-sp]"), ticking = false;
  function para() {
    ticking = false; var y = Math.min(scrollY, 900);
    if (phone) { phone.style.setProperty("--py", (-y * .06).toFixed(1)); phone.style.setProperty("--ps", (1 + Math.min(y, 500) / 500 * .04).toFixed(3)); }
    cards.forEach(function (c) { c.style.setProperty("--fy", (-y * +c.dataset.sp).toFixed(1)); });
  }
  if (!reduce) { addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(para); } }, { passive: true }); para(); }
  /* 3. Mobile : les cartes se fondent et se redressent pendant qu'on les fait glisser */
  document.querySelectorAll("[data-swipe]").forEach(function (box) {
    var items = [].slice.call(box.children), dots = box.parentNode.querySelector(".swdots");
    if (dots) dots.innerHTML = items.map(function () { return "<i></i>"; }).join("");
    var di = dots ? [].slice.call(dots.children) : [];
    function upd() {
      if (box.scrollWidth <= box.clientWidth + 4) { items.forEach(function (it) { it.style.removeProperty("--o"); it.style.removeProperty("--s"); }); return; }
      var mid = box.scrollLeft + box.clientWidth / 2, best = 0, bd = 1e9;
      items.forEach(function (it, i) {
        var c = it.offsetLeft + it.offsetWidth / 2, d = Math.abs(c - mid) / it.offsetWidth;
        it.style.setProperty("--o", Math.max(.45, 1 - d * .55).toFixed(3)); it.style.setProperty("--s", Math.max(.92, 1 - d * .08).toFixed(3));
        if (d < bd) { bd = d; best = i; }
      });
      di.forEach(function (d, i) { d.classList.toggle("on", i === best); });
    }
    box.addEventListener("scroll", function () { requestAnimationFrame(upd); }, { passive: true }); addEventListener("resize", upd); upd();
  });
  /* 4. Petit réseau dessiné : vous, vos clients, et les personnes qu'ils connaissent */
  var svg = document.getElementById("netMini");
  if (svg) {
    var NS = "http://www.w3.org/2000/svg", h = "", GA = 2.39996;
    for (var i = 0; i < 9; i++) {
      var a = i * GA, r = 46 + (i % 3) * 6, x = Math.cos(a) * r, y = Math.sin(a) * r;
      h += '<line x1="0" y1="0" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="rgba(255,255,255,.18)"/>';
      for (var j = 0; j < 5; j++) { var aa = a + (j - 2) * .11, rr = 86 + ((i * 7 + j * 13) % 20); h += '<circle cx="' + (Math.cos(aa) * rr).toFixed(1) + '" cy="' + (Math.sin(aa) * rr).toFixed(1) + '" r="2.4" fill="' + (j % 2 ? "#FFB98F" : "#B8BCFF") + '" opacity=".85"/>'; }
      h += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="6" fill="#FF782E"/>';
    }
    h += '<circle r="20" fill="#fff"/><text y="5" text-anchor="middle" font-size="13" font-weight="800" fill="#17151B">Vous</text>';
    svg.innerHTML = h;
  }
  /* 5. Mobile : le bouton « Analyser » collé en bas apparaît une fois la carte du haut passée, et disparaît sur l'appel final */
  var mc = document.getElementById("mcta"), ac = document.getElementById("qcard") || document.getElementById("acard"), fin = document.querySelector(".fin3");
  if (mc && ac && fin) {
    var mcu = function () { var past = ac.getBoundingClientRect().bottom < 0, end = fin.getBoundingClientRect().top < innerHeight * .9; mc.classList.toggle("show", past && !end); };
    addEventListener("scroll", mcu, { passive: true }); mcu();
  }
  /* 6. Tarifs : tous les montants viennent de /pricing.json (assets/prix.js). Prix fondateur tant que l'offre est ouverte
     (100 premiers abonnés et jusqu'à la date de fin) : « Prix fondateur : X. Prix normal ensuite : Y. » Jamais de prix barré. */
  var year = false, founder = true, teamFounder = true, D = null;
  function prices() {
    if (!D || !window.RechargePrix) return;
    var eur = window.RechargePrix.eur;
    document.querySelectorAll("#tarifs .pc[data-t]").forEach(function (c) {
      var t = D.tiers[c.dataset.t]; if (!t) return;
      var per = t.perPerson ? " par personne" : "", n = year ? t.year : t.month, f = year ? t.founderYear : t.founderMonth, u = year ? "/ an" : "/ mois";
      var fk = !!f && (c.dataset.t === "equipe" ? teamFounder : founder);   // 19/12 : l'Essentiel a aussi son prix fondateur (mêmes 100 places que le Pro)
      var one = !year && D.firstMonth && D.firstMonth.tiers.indexOf(c.dataset.t) >= 0;   // 1er mois à 1 €
      c.querySelector(".pv").textContent = eur(fk ? f : n);
      c.querySelector(".pu").textContent = u + (t.perPerson ? " / pers." : "");
      c.querySelector(".pb").textContent = (one ? "1er mois à 1 €. " : "") + (fk
        ? "Prix fondateur : " + eur(f) + (year ? "/an" : "/mois") + per + ". Prix normal ensuite : " + eur(n) + (year ? "/an" : "/mois") + per + "."
        : (year ? "Facturé une fois par an" : "Sans engagement") + per + ".");
    });
  }
  var tog = document.querySelector(".tog");
  if (tog) tog.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    tog.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
    year = b.dataset.p === "year"; prices(); buyLinks();
  });
  /* 17/12 : chaque bouton des tarifs ouvre directement le paiement de son offre, à la période choisie */
  function buyLinks() { document.querySelectorAll("a[data-buy]").forEach(function (a) { a.href = "/app/?offre=" + a.dataset.buy + "&periode=" + (year ? "an" : "mois") + "#abonnement"; }); }
  buyLinks();
  /* Pro : « Tarif spécial fondateur » visible seulement tant que le prix fondateur est ouvert */
  function spBadge() { var c = document.querySelector(".pc.sp"); if (c) c.classList.toggle("nosp", !founder);
    var e = document.querySelector(".pc.ess"); if (e) e.classList.toggle("nosp", !founder);
    var t = document.querySelector('.pc.hot[data-t="equipe"]'); if (t) t.classList.toggle("nosp", !teamFounder); }
  if (window.RechargePrix) window.RechargePrix.ready.then(function (d) {
    D = d; founder = Date.now() <= new Date(d.founder.until + "T23:59:59").getTime(); prices(); spBadge();
    fetch("/api/offers").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && typeof j.founderOpen === "boolean") { founder = j.founderOpen; teamFounder = j.founderOpen && j.teamFounderLeft > 0; prices();
      var pl = document.querySelector("[data-places]"); if (pl && j.founderOpen) pl.textContent = "Encore " + j.founderLeft + " places sur " + j.founderTotal + ". ";
      var fb = document.querySelector("[data-fondateur]"); if (fb && !j.founderOpen) fb.style.display = "none"; spBadge(); } }).catch(function () {});
  });
  prices();
})();

/* Téléphone de l'accueil : la démo en direct seulement sur ordinateur ; sur mobile, de vraies captures qui défilent (plus fluide) */
(function () {
  if (document.querySelector(".h3stage[hidden]")) return;   // caché depuis le 15/12 : rien à charger
  var fr = document.getElementById("demo"), show = document.querySelector(".capshow");
  if (fr && fr.dataset.src && matchMedia("(min-width: 760px)").matches) fr.src = fr.dataset.src;
  if (!show) return;
  var imgs = show.querySelectorAll("img"), dots = show.querySelectorAll(".capdots i"), k = 0, timer;
  function go(n) { imgs[k].classList.remove("on"); dots[k].classList.remove("on"); k = (n + imgs.length) % imgs.length; imgs[k].classList.add("on"); dots[k].classList.add("on"); }
  function start() { clearInterval(timer); timer = setInterval(function () { go(k + 1); }, 3400); }
  show.addEventListener("click", function () { go(k + 1); start(); });
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) start();
})();

/* 14/12 · Le film : le téléphone reste à l'écran pendant qu'on défile ; il arrive en profondeur, s'incline doucement,
   et les écrans se remplacent en profondeur (l'ancien recule, le nouveau arrive), au lieu de s'empiler. */
(function () {
  var film = document.getElementById("film"); if (!film) return;
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var tilt = film.querySelector(".fp-tilt"), shots = film.querySelectorAll(".fs"), copy = film.querySelectorAll(".fco"),
    chips = film.querySelectorAll(".fchip"), dots = film.querySelectorAll(".film-dots i"), N = shots.length, cur = 0, tick = false;
  function show(n) {
    if (n === cur) return;
    for (var j = 0; j < N; j++) {
      shots[j].classList.toggle("on", j === n); shots[j].classList.toggle("gone", j < n);
      copy[j] && copy[j].classList.toggle("on", j === n); chips[j] && chips[j].classList.toggle("on", j === n); dots[j] && dots[j].classList.toggle("on", j === n);
    }
    cur = n;
  }
  if (reduce || !document.documentElement.classList.contains("mv")) {   // sans animation : un appui change d'écran
    film.querySelector(".phone").addEventListener("click", function () { show((cur + 1) % N); }); return;
  }
  function frame() {
    tick = false;
    var r = film.getBoundingClientRect(), h = innerHeight, run = r.height - h;
    // t : 0 quand la section arrive en bas de l'écran, 1 après 15 % de la scène fixée (gros plan → téléphone posé)
    var t = Math.max(0, Math.min(1, (h - r.top) / (h + run * .15)));
    var p = Math.max(0, Math.min(.9999, -r.top / run));
    var e = 1 - Math.pow(1 - t, 3), q = Math.max(0, Math.min(.9999, (p - .12) / .88));
    tilt.style.setProperty("--fop", Math.min(1, .2 + t * 1.6).toFixed(3));
    tilt.style.setProperty("--fsc", (2.1 - e * 1.1).toFixed(3));                         // gros plan puis recul
    tilt.style.setProperty("--fty", ((1 - e) * 26).toFixed(1) + "vh");
    tilt.style.setProperty("--frx", ((1 - e) * 22 + Math.sin(q * Math.PI * 2) * 2.5).toFixed(2) + "deg");
    tilt.style.setProperty("--fry", ((1 - e) * -18 + (q - .5) * 16).toFixed(2) + "deg");
    tilt.style.setProperty("--frz", ((1 - e) * 8).toFixed(2) + "deg");
    tilt.style.setProperty("--fsw", (-60 + ((q * N) % 1) * 120).toFixed(1) + "%");     // le reflet glisse à chaque écran
    film.style.setProperty("--fgl", e.toFixed(3));
    show(Math.min(N - 1, Math.floor(q * N)));
  }
  function on() { if (!tick) { tick = true; requestAnimationFrame(frame); } }
  addEventListener("scroll", on, { passive: true }); addEventListener("resize", on); frame();
  dots.forEach(function (d, j) { d.style.cursor = "pointer"; d.addEventListener("click", function () { var r = film.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) * (j + .5) / N, behavior: "smooth" }); }); });
})();

/* Avant / après : on fait glisser la poignée (souris, doigt ou flèches du clavier) ; un petit aller-retour montre qu'on peut le faire */
(function () {
  var ba = document.getElementById("ba"); if (!ba) return;
  var h = ba.querySelector(".ba-h"), drag = false, touched = false;
  function set(x) { x = Math.max(4, Math.min(96, x)); ba.style.setProperty("--x", x + "%"); h.setAttribute("aria-valuenow", Math.round(x)); }
  function at(ev) { var r = ba.getBoundingClientRect(); set((ev.clientX - r.left) / r.width * 100); }
  ba.addEventListener("pointerdown", function (ev) { drag = true; touched = true; ba.setPointerCapture(ev.pointerId); at(ev); });
  ba.addEventListener("pointermove", function (ev) { if (drag) at(ev); });
  ba.addEventListener("pointerup", function () { drag = false; }); ba.addEventListener("pointercancel", function () { drag = false; });
  h.addEventListener("keydown", function (ev) { var v = +h.getAttribute("aria-valuenow"); if (ev.key === "ArrowLeft") { set(v - 5); ev.preventDefault(); } if (ev.key === "ArrowRight") { set(v + 5); ev.preventDefault(); } touched = true; });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  var io = new IntersectionObserver(function (en) {
    if (!en[0].isIntersecting) return; io.disconnect();
    var t0 = performance.now();
    (function f(t) { if (touched) return; var k = (t - t0) / 2200; if (k > 1) return set(50); set(50 + Math.sin(k * Math.PI * 2) * 30); requestAnimationFrame(f); })(t0);
  }, { threshold: .6 });
  io.observe(ba);
})();

/* Pépite : ses phrases défilent, ses yeux suivent la souris */
(function () {
  var bub = document.getElementById("ppBub"); if (!bub) return;
  var L = ["Commencez par Marie : son thé détox est fini depuis 2 jours.", "Léa hésite ? Je vous propose la réponse.", "Karim n'a rien fait depuis 15 jours : un petit message ?", "Votre liste de noms, on la fait ensemble ?", "Julie est ravie : c'est le moment de lui demander une recommandation."], k = 0;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setInterval(function () {
    bub.classList.add("out"); setTimeout(function () { k = (k + 1) % L.length; bub.textContent = L[k]; bub.classList.remove("out"); }, 350);
  }, 3600);
  var eyes = document.querySelector(".pp-eyes"), svg = document.querySelector(".pp-svg");
  if (eyes && svg && matchMedia("(pointer: fine)").matches) addEventListener("mousemove", function (e) {
    var r = svg.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1;
    eyes.style.translate = (dx / d * 2).toFixed(2) + "px " + (dy / d * 2).toFixed(2) + "px";
  }, { passive: true });
})();

/* Ce que Recharge peut rapporter : clients × rachats par an × panier × part rattrapée (hypothèse choisie). Prix de Recharge lu dans /pricing.json. */
(function () {
  var N = document.getElementById("cN"); if (!N) return;
  var B = document.getElementById("cB"), R = document.getElementById("cR"), P = document.getElementById("cP"), out = document.getElementById("cOut"), shown = 0, year = 0;
  var fmt = function (n) { return Math.round(n).toLocaleString("fr-FR"); };
  fetch("/pricing.json").then(function (r) { return r.json(); }).then(function (d) {
    var t = d.tiers && d.tiers.pro, open = d.founder && Date.now() <= new Date(d.founder.until + "T23:59:59").getTime();
    year = t ? (open && t.founderYear ? t.founderYear : t.year) / 100 : 0; calc();
  }).catch(function () {});
  function pick(box) { box.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; box.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); }); calc(); }); }
  pick(R); pick(P);
  function val(box) { return +box.querySelector(".on").dataset.v; }
  function calc() {
    var n = +N.value, b = +B.value, r = val(R), p = val(P), v = Math.round(n * r * b * p / 100 / 10) * 10;
    [N, B].forEach(function (el) { el.style.setProperty("--p", ((el.value - el.min) / (el.max - el.min) * 100) + "%"); });
    document.getElementById("cvN").textContent = n; document.getElementById("cvB").textContent = b + " €";
    document.getElementById("cMo").textContent = fmt(v / 12) + " €";
    document.getElementById("cF").textContent = n + " clients × " + r + " rachats par an × " + b + " € × " + p + " %";
    document.getElementById("cX").innerHTML = year && v ? "soit environ <b>" + (v / year).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " fois</b> le prix de Recharge à l'année" : "";
    var c = n <= 10 ? 0 : n <= 25 ? 1 : n <= 50 ? 2 : n <= 100 ? 3 : 4; document.getElementById("cGo").href = "/analyse/?c=" + c;
    var from = shown, t0 = performance.now(); shown = v;
    (function f(t) { var k = Math.min(1, (t - t0) / 600); out.textContent = fmt(from + (v - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0);
  }
  N.addEventListener("input", calc); B.addEventListener("input", calc); calc();
})();

/* Bento « Trouver plus » : les étapes s'allument l'une après l'autre */
(function () {
  var s = document.getElementById("steps7"); if (!s || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var it = s.querySelectorAll("span"), k = 0;
  setInterval(function () { it[k].classList.remove("on"); k = (k + 1) % it.length; it[k].classList.add("on"); }, 1600);
})();

/* 15/12 · Assistant vocal Pépite, scène fixée : Pépite arrive en grand et bouge, rétrécit à sa place (sans descendre),
   puis chaque fonction passe à l'écran pendant qu'on défile ; Pépite saute à chaque changement. Ensuite le site reprend. */
(function () {
  var vo = document.getElementById("fonctionnement"); if (!vo || !vo.classList.contains("vo")) return;
  var pw = vo.querySelector(".vo-pepw"), pe = vo.querySelector(".vo-pep"), xs = vo.querySelectorAll(".vx"), cs = vo.querySelectorAll(".vco"),
    ds = vo.querySelectorAll(".vo-dots i"), st = document.getElementById("voState"), N = xs.length, cur = 0, landed = false, tick = false, BIG = .3;
  function hop(cls) { pe.classList.remove("hop", "land"); void pe.offsetWidth; pe.classList.add(cls); }
  function show(n) {
    if (n === cur) return;
    for (var j = 0; j < N; j++) { xs[j].classList.toggle("on", j === n); xs[j].classList.toggle("gone", j < n); cs[j] && cs[j].classList.toggle("on", j === n); ds[j] && ds[j].classList.toggle("on", j === n); }
    cur = n; if (st) st.textContent = n === N - 1 ? "Ou à la main, comme vous voulez." : "C'est noté."; hop("hop");
  }
  if (!document.documentElement.classList.contains("mv") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    vo.querySelector(".vo-demo").addEventListener("click", function () { show((cur + 1) % N); }); return;
  }
  var dx = 0, dy = 0;
  function measure() {   // où Pépite se tient quand il est en grand : au centre de l'écran (pas plus bas que sa place)
    pw.style.setProperty("--vdx", "0px"); pw.style.setProperty("--vdy", "0px"); pw.style.setProperty("--vsc", "1");
    var r = pw.getBoundingClientRect(), sr = vo.querySelector(".vo-stage").getBoundingClientRect();
    dx = (sr.left + sr.width / 2) - (r.left + r.width / 2);
    dy = (sr.top + sr.height * .56) - (r.top + r.height / 2);
  }
  function frame() {
    tick = false;
    var r = vo.getBoundingClientRect(), h = innerHeight, run = r.height - h;
    var p = Math.max(0, Math.min(.9999, -r.top / run));
    if (!landed && r.top < h * .5) { landed = true; hop("land"); }
    var k = Math.max(0, Math.min(1, (p - .12) / (BIG - .12))), e = k * k * (3 - 2 * k);   // 0 = en grand, 1 = à sa place
    var big = innerWidth < 860 ? 2.6 : 3.4;
    vo.style.setProperty("--vbig", (1 - e).toFixed(3));
    pw.style.setProperty("--vsc", (big - (big - 1) * e).toFixed(3));
    pw.style.setProperty("--vdx", (dx * (1 - e)).toFixed(1) + "px");
    pw.style.setProperty("--vdy", (dy * (1 - e)).toFixed(1) + "px");
    var q = Math.max(0, Math.min(.9999, (p - BIG) / (1 - BIG)));
    show(Math.min(N - 1, Math.floor(q * N)));
  }
  function on() { if (!tick) { tick = true; requestAnimationFrame(frame); } }
  measure(); addEventListener("resize", function () { measure(); on(); }); addEventListener("scroll", on, { passive: true }); frame();
  ds.forEach(function (d, j) { d.style.cursor = "pointer"; d.addEventListener("click", function () { var r = vo.getBoundingClientRect(), run = r.height - innerHeight; scrollTo({ top: scrollY + r.top + run * (BIG + (1 - BIG) * (j + .5) / N), behavior: "smooth" }); }); });
})();

/* 17/12 · Haut de page : Pépite en 3 temps.
   1. Que vendez-vous ?  2. Une vraie cliente : prénom, produit, quand → date de relance + message prêt (même calcul que /analyse/)
   3. Comment vous appelez-vous ? → /analyse/ (onboarding) avec tout déjà rempli. Rien n'est envoyé ni enregistré. */
(function () {
  var q = document.getElementById("qcard"); if (!q || !q.classList.contains("pq")) return;
  var say = document.getElementById("pqSay"), body = document.getElementById("pqBody"), dots = q.querySelectorAll(".pq-dots i");
  var tr = function (e) { try { window.rcTrack && window.rcTrack(e); } catch (x) {} };
  var esc = function (t) { return String(t).replace(/[&<>"']/g, function (m) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]; }); };
  // mêmes univers, durées et exemples que la page Analyse (CATS, PRODS)
  var CATS = [["Bien-être", 30, ["Thé détox", "Complément vitalité", "Collagène"], '<path d="M12 21c-5-3-8-6.5-8-10.5A4.5 4.5 0 0 1 12 8a4.5 4.5 0 0 1 8 2.5C20 14.5 17 18 12 21z"/>'],
    ["Cosmétiques", 45, ["Crème de jour", "Sérum", "Shampoing"], '<path d="M9 3h6v4H9z"/><path d="M8 7h8l1 14H7z"/>'],
    ["Maison", 60, ["Lessive", "Liquide vaisselle", "Nettoyant multi-usage"], '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>'],
    ["Cuisine", 90, ["Épices", "Huile d'olive", "Robot pâtissier"], '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9 7c0-1.5 1-2 1-3.5M14 7c0-1.5 1-2 1-3.5"/>'],
    ["Parfums, bougies", 45, ["Bougie parfumée", "Parfum", "Diffuseur"], '<path d="M12 3c2 3 4 4.5 4 7.5a4 4 0 0 1-8 0C8 7.5 10 6 12 3z"/><path d="M9 21h6M12 15v6"/>'],
    ["Autre", 45, ["Mon produit"], '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>']];
  var AGO = [[7, "1 semaine"], [14, "2 semaines"], [30, "1 mois"], [60, "2 mois"]];
  var st = { cat: null, name: "", prod: "", ago: 14, me: "" };
  var svg = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };
  var talk = function (t) { say.classList.remove("in"); void say.offsetWidth; say.textContent = t; say.classList.add("in"); };
  var step = function (n) { dots.forEach(function (d, i) { d.classList.toggle("on", i <= n); }); body.classList.remove("in"); void body.offsetWidth; body.classList.add("in"); };
  var first = function () { return (st.name.trim().split(/\s+/)[0] || "Julie").replace(/^./, function (c) { return c.toUpperCase(); }); };
  var prod = function () { return st.prod.trim() || CATS[st.cat][2][0]; };
  var low = function (t) { return t.charAt(0).toLowerCase() + t.slice(1); };
  var dayFmt = function (n) { var d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }); };

  function s1() {
    step(0);
    body.innerHTML = '<div class="qchips">' + CATS.map(function (c, i) { return '<button type="button" data-cat="' + i + '">' + svg(c[3]) + "<span>" + c[0] + "</span></button>"; }).join("") + "</div>";
    body.querySelectorAll("[data-cat]").forEach(function (b) {
      b.addEventListener("click", function () { st.cat = +b.dataset.cat; b.classList.add("sel"); tr("accueil_q1"); setTimeout(s2, 180); });
    });
  }
  function preview() {
    var box = document.getElementById("pqRes"); if (!box) return;
    var left = CATS[st.cat][1] - st.ago, p = first();
    var when = left <= 0 ? "Relancez " + esc(p) + " aujourd’hui" : left <= 5 ? "Relancez " + esc(p) + " cette semaine" : "Je vous rappelle " + esc(p) + " " + dayFmt(left - 5);
    var why = left <= 0 ? "Sa réserve de " + esc(low(prod())) + " est sans doute finie." : "Sa réserve de " + esc(low(prod())) + " sera finie dans environ " + left + " jours.";
    var msg = "Coucou " + p + " ! Ta réserve de " + low(prod()) + (left <= 0 ? " doit être finie." : " doit bientôt être finie.") + " Je t’en mets de côté ?";
    box.innerHTML = '<div class="pq-when"><b>' + when + "</b><small>" + why + " Durée estimée, vous la réglez dans l’appli.</small></div>" +
      '<div class="pq-msg">' + esc(msg) + '<small>Message prêt · WhatsApp ou SMS</small></div>';
  }
  function s2() {
    var c = CATS[st.cat];
    talk(c[0] === "Autre" ? "Parfait. Prenez une de vos clientes : son prénom, ce qu’elle a pris, et quand ?" : c[0] + ", j’adore. Prenez une de vos clientes : son prénom, ce qu’elle a pris, et quand ?");
    step(1);
    body.innerHTML = '<div class="pq-f"><input id="pqName" placeholder="Prénom de votre cliente" autocomplete="off" maxlength="30">' +
      '<input id="pqProd" placeholder="Ce qu’elle a pris (ex. : ' + esc(c[2][0]) + ')" autocomplete="off" maxlength="40"></div>' +
      (c[2].length > 1 ? '<div class="pq-chips" data-k="prod">' + c[2].map(function (x) { return '<button type="button" data-v="' + esc(x) + '">' + esc(x) + "</button>"; }).join("") + "</div>" : "") +
      '<div class="pq-lab">Acheté il y a</div><div class="pq-chips" data-k="ago">' + AGO.map(function (a) { return '<button type="button" data-v="' + a[0] + '"' + (a[0] === st.ago ? ' class="on"' : "") + ">" + a[1] + "</button>"; }).join("") + "</div>" +
      '<div class="pq-res" id="pqRes"></div>' +
      '<div class="pq-nav"><button type="button" class="qback" aria-label="Revenir">‹</button><button type="button" class="btn orange" id="pqGo">C’est exactement ça<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>';
    var n = document.getElementById("pqName"), pr = document.getElementById("pqProd");
    n.addEventListener("input", function () { st.name = n.value; preview(); });
    pr.addEventListener("input", function () { st.prod = pr.value; body.querySelectorAll('[data-k="prod"] button').forEach(function (x) { x.classList.toggle("on", x.dataset.v === pr.value); }); preview(); });
    body.querySelectorAll(".pq-chips button").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.parentNode.dataset.k; b.parentNode.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        if (k === "prod") { st.prod = b.dataset.v; pr.value = b.dataset.v; } else st.ago = +b.dataset.v;
        preview();
      });
    });
    body.querySelector(".qback").addEventListener("click", function () { talk("Vous vendez quoi ?"); s1(); });
    document.getElementById("pqGo").addEventListener("click", function () { tr("accueil_essai"); s3(); });
    preview();
    if (matchMedia("(min-width:700px)").matches) n.focus({ preventScroll: true });
  }
  function s3() {
    talk("Et je fais ça pour toutes vos clientes, chaque matin, sans rien oublier. Et vous, comment vous appelez-vous ?");
    step(2);
    body.innerHTML = '<form class="pq-me" id="pqMe" novalidate><input id="pqMeIn" placeholder="Votre prénom" autocomplete="given-name" autocapitalize="words" maxlength="30">' +
      '<button type="submit" class="btn orange" id="pqMeGo" disabled>Créer mon plan<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>' +
      '<p class="pq-sub">Encore 4 petites questions et Pépite vous montre ce que votre activité peut vous rapporter.</p>';
    var i = document.getElementById("pqMeIn"), g = document.getElementById("pqMeGo");
    i.addEventListener("input", function () { st.me = i.value; g.disabled = !i.value.trim(); });
    document.getElementById("pqMe").addEventListener("submit", function (e) {
      e.preventDefault(); if (!st.me.trim()) return; tr("analyse_cta");
      var u = new URLSearchParams({ cat: st.cat, me: st.me.trim().slice(0, 30), cl: first(), pr: prod().slice(0, 40), ago: st.ago });
      location.href = "/analyse/?" + u.toString();
    });
    if (matchMedia("(min-width:700px)").matches) i.focus({ preventScroll: true });
  }
  s1();
})();

/* 17/12 · iPhone : les rangées de cartes (.sw) se font glisser du doigt, avec des points qui suivent */
(function () {
  var mq = matchMedia("(max-width:760px)");
  document.querySelectorAll(".sw").forEach(function (box) {
    var n = box.children.length; if (n < 2) return;
    var dots = document.createElement("div"); dots.className = "swdots"; dots.setAttribute("aria-hidden", "true");
    for (var i = 0; i < n; i++) dots.appendChild(document.createElement("i"));
    box.parentNode.insertBefore(dots, box.nextSibling);
    var upd = function () {
      if (!mq.matches) return;
      var c = box.children, best = 0, bd = 1e9, x = box.getBoundingClientRect().left + 20;
      for (var j = 0; j < c.length; j++) { var d = Math.abs(c[j].getBoundingClientRect().left - x); if (d < bd) { bd = d; best = j; } }
      dots.querySelectorAll("i").forEach(function (d, j) { d.classList.toggle("on", j === best); });
    };
    box.addEventListener("scroll", upd, { passive: true }); addEventListener("resize", upd); upd();
    // Tarifs : on arrive sur l'offre Pro (au milieu)
    if (box.classList.contains("price3") && mq.matches) requestAnimationFrame(function () { var pro = box.querySelector('[data-t="pro"]'); if (pro) { box.scrollLeft = pro.offsetLeft - 20; upd(); } });
  });
})();

