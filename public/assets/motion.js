"use strict";
/* Recharge · couche « mouvement » du site (13/12/2026). Les 7 détails :
   1. transitions de sections (la suivante arrive en douceur), 2. transitions entre pages (sans écran blanc, préchargement),
   3. parallaxe, 4. apparitions au fil du défilement (en cascade), 5. curseur qui réagit et boutons aimantés,
   6. photos et captures qui entrent en scène, 7. micro-animations (survol, inclinaison des cartes).
   Tout se coupe si la personne a demandé « réduire les animations ». Pour tout couper : retirer ce fichier ou la classe html.mv. */
(function () {
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  var root = document.documentElement;
  if (reduce) return;
  root.classList.add("mv");
  /* 17/12 : mode calme. Une seule règle de mouvement (fondu discret, une fois), tout le reste coupé.
     Les effets sont gardés dans ce fichier : passer CALM à false pour les retrouver. */
  var CALM = true;
  if (CALM) root.classList.add("calm");
  var raf = window.requestAnimationFrame.bind(window), clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  /* 2. Transitions entre pages : préchargement des pages du site au survol (Chrome), fondu à l'arrivée */
  try {
    if (HTMLScriptElement.supports && HTMLScriptElement.supports("speculationrules")) {
      var sr = document.createElement("script"); sr.type = "speculationrules";
      sr.textContent = JSON.stringify({ prefetch: [{ source: "document", where: { and: [{ href_matches: "/*" }, { not: { href_matches: "/app/*" } }, { not: { href_matches: "/api/*" } }] }, eagerness: "moderate" }] });
      document.head.appendChild(sr);
    }
  } catch (e) {}
  addEventListener("pageshow", function () { root.classList.add("mv-in"); });

  /* Onglet du navigateur : quand on part, le titre change ; quand on revient, il reprend */
  var title = document.title;
  if (!CALM) document.addEventListener("visibilitychange", function () { document.title = document.hidden ? "Vos clients vous attendent · Recharge" : title; });

  /* 4. Apparitions en cascade : les enfants des grilles arrivent l'un après l'autre */
  if (!CALM) document.querySelectorAll(".bento, .res-band, .st3s, .steps, .faq, .chipsf, .bw-row, .tp3, .cards, .grid3").forEach(function (g) {
    Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty("--mvi", i); c.classList.add("mv-st"); });
  });
  var auto = CALM ? [] : document.querySelectorAll(".mv-st, main h2, section h2, .mv-img, figure img, .capg figure");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("mv-on"); io.unobserve(e.target); } }); }, { threshold: .12, rootMargin: "0px 0px -8% 0px" });
    auto.forEach(function (e) { e.classList.add("mv-a"); io.observe(e); });
  }

  /* 1 et 3. Sections qui arrivent en douceur + parallaxe, en un seul calcul par image */
  if (CALM) return;
  var secs = Array.prototype.slice.call(document.querySelectorAll("main > section, body > section")).filter(function (s, i) { return i > 0 && !s.hidden && !s.hasAttribute("data-nomv") && !s.querySelector(".mcta, .sfab, .pbanner"); });
  secs.forEach(function (s) { s.classList.add("mv-sec"); });
  var par = Array.prototype.slice.call(document.querySelectorAll("[data-par], .blob, .ab-ph img, .capg figure:nth-child(odd)"));
  var ticking = false;
  function frame() {
    ticking = false; var h = innerHeight;
    secs.forEach(function (s) { var r = s.getBoundingClientRect(); if (r.top > h * 1.2 || r.bottom < -h * .2) return;
      s.style.setProperty("--mv", (r.bottom <= h + 80 ? 1 : clamp((h - r.top) / (h * .55), 0, 1)).toFixed(3)); });
    par.forEach(function (el) { var r = el.getBoundingClientRect(); if (r.top > h || r.bottom < 0) return;
      var sp = +(el.getAttribute("data-par") || (el.classList.contains("blob") ? .12 : .06)), c = r.top + r.height / 2 - h / 2;
      el.style.setProperty("--pary", (-c * sp).toFixed(1) + "px"); });
  }
  function onScroll() { if (!ticking) { ticking = true; raf(frame); } }
  addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); frame();

  if (!fine) return;
  /* 5. Curseur qui réagit : un point qui suit, un anneau qui grandit sur ce qui se touche, un libellé sur les cartes */
  var dot = document.createElement("div"), ring = document.createElement("div");
  dot.className = "mv-dot"; ring.className = "mv-ring"; ring.innerHTML = "<span></span>";
  document.body.appendChild(ring); document.body.appendChild(dot); root.classList.add("mv-cur");
  var mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my, shown = false;
  addEventListener("mousemove", function (e) { mx = e.clientX; my = e.clientY; dot.style.transform = "translate(" + mx + "px," + my + "px)"; if (!shown) { shown = true; rx = mx; ry = my; root.classList.add("mv-cur-on"); } }, { passive: true });
  document.addEventListener("mouseleave", function () { shown = false; root.classList.remove("mv-cur-on"); });
  (function loop() { rx += (mx - rx) * .18; ry += (my - ry) * .18; ring.style.transform = "translate(" + rx.toFixed(1) + "px," + ry.toFixed(1) + "px)"; raf(loop); })();
  var label = ring.firstChild;
  document.addEventListener("mouseover", function (e) {
    var t = e.target.closest ? e.target.closest("a, button, summary, [data-cursor], input, textarea, select, label") : null;
    root.classList.toggle("mv-hov", !!t && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    root.classList.toggle("mv-txt", !!t && /^(INPUT|TEXTAREA)$/.test(t.tagName));
    var card = e.target.closest ? e.target.closest("[data-cursor], .bx, .capg figure") : null;
    label.textContent = card ? (card.getAttribute("data-cursor") || (card.querySelector("a") ? "Voir" : "")) : "";
    root.classList.toggle("mv-lab", !!label.textContent);
  });
  addEventListener("mousedown", function () { root.classList.add("mv-down"); });
  addEventListener("mouseup", function () { root.classList.remove("mv-down"); });

  /* Boutons aimantés : ils viennent un peu vers la souris */
  document.querySelectorAll(".btn.orange, .btn.primary, .nav .btn, .mag").forEach(function (b) {
    b.classList.add("mv-mag");
    b.addEventListener("mousemove", function (e) { var r = b.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      b.style.transform = "translate(" + (x * .22).toFixed(1) + "px," + (y * .32).toFixed(1) + "px)"; b.style.setProperty("--mx", (e.clientX - r.left) + "px"); b.style.setProperty("--my", (e.clientY - r.top) + "px"); });
    b.addEventListener("mouseleave", function () { b.style.transform = ""; });
  });

  /* 7. Cartes qui s'inclinent légèrement sous la souris, avec un reflet */
  document.querySelectorAll(".bx, .capg figure, .tcard, .pcard, .price").forEach(function (c) {
    c.classList.add("mv-tilt");
    c.addEventListener("mousemove", function (e) { var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      c.style.setProperty("--rx", (-y * 5).toFixed(2) + "deg"); c.style.setProperty("--ry", (x * 6).toFixed(2) + "deg");
      c.style.setProperty("--gx", ((x + .5) * 100).toFixed(1) + "%"); c.style.setProperty("--gy", ((y + .5) * 100).toFixed(1) + "%"); });
    c.addEventListener("mouseleave", function () { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
  });
})();
