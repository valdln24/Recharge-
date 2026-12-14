"use strict";
/* Script commun à toutes les pages du site. Chaque bloc ne s'active que si ses éléments sont présents. */
const $ = id => document.getElementById(id);

/* Navigation qui se fige au défilement */
const nav = $("nav");
if (nav) addEventListener("scroll", () => nav.classList.toggle("solid", scrollY > 10), { passive: true });
if ($("year")) $("year").textContent = new Date().getFullYear();

/* Téléphone : l'appli de démonstration est affichée à l'échelle de l'écran */
const screen = $("screen"), frame = $("demo");
if (screen && frame) {
  const fitPhone = () => {
    const s = screen.clientWidth / 375;
    frame.style.transform = `scale(${s})`;
    frame.style.height = (screen.clientHeight / s) + "px";
  };
  new ResizeObserver(fitPhone).observe(screen); fitPhone();
}

/* Bandeau défilant : contenu doublé pour une boucle continue */
const track = $("track");
if (track) track.innerHTML += track.innerHTML;

/* Jauge en segments (bloc résultats) */
const dialSvg = $("dialSvg");
if (dialSvg) {
  const lerp = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const [x, y] = [p(a), p(b)];
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
  const n = 19, lit = Math.round(Number(dialSvg.dataset.value || .42) * n), cx = 130, cy = 134, R = 104;
  let h = "";
  for (let i = 0; i < n; i++) {
    const th = 192 + i * (156 / (n - 1)), r = th * Math.PI / 180, t = i / (n - 1);
    const x = (cx + R * Math.cos(r)).toFixed(1), y = (cy + R * Math.sin(r)).toFixed(1);
    const c = i < lit ? (t < .5 ? lerp("#6f86ff", "#ffb48c", t * 2) : lerp("#ffb48c", "#ff4f1a", (t - .5) * 2)) : "rgba(255,255,255,.09)";
    h += `<rect x="${(x - 6.5).toFixed(1)}" y="${(y - 17).toFixed(1)}" width="13" height="34" rx="6.5" style="--c:${c};transition-delay:${i * 45}ms" transform="rotate(${(th - 90).toFixed(1)} ${x} ${y})"/>`;
  }
  dialSvg.innerHTML = h;
}

/* Compteurs animés */
function countUp(el) {
  const to = Number(el.dataset.to), t0 = performance.now(), d = 1400;
  const step = now => { const k = Math.max(0, Math.min(1, (now - t0) / d)), e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(to * e).toLocaleString("fr-FR"); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* Offre Équipe : chacun paie sa part, au même prix qu'en solo (prix unique depuis le 10/12/2026), sans minimum.
   Prix lus dans la source unique /pricing.json : rien n'est écrit ici. */
let TEAM_PER = 0, PRO_M = 0;
const pricingLoaded = fetch("/pricing.json").then(r => r.json()).then(d => { TEAM_PER = d.tiers.equipe.month / 100; PRO_M = d.tiers.pro.month / 100; return d; }).catch(() => null);
const teamTotal = n => Math.round(n * TEAM_PER * 100) / 100;
const teamSize = $("teamSize");
const eur = n => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
if (teamSize) {
  const updateTeam = animate => {
    const n = Number(teamSize.value), total = teamTotal(n);
    const priceEl = $("teamPer");
    $("teamSizeOut").textContent = n;
    const per = $("teamPer");
    if (per) per.innerHTML = `Équipe de ${n} : chacun paie ${eur(TEAM_PER)} par mois. Vous touchez <b>${eur(Math.round((n - 1) * TEAM_PER * 25) / 100)}</b> par mois (25 % des ${n - 1} autres abonnements, au prix normal)`;
    teamSize.style.setProperty("--p", ((n - teamSize.min) / (teamSize.max - teamSize.min) * 100) + "%");
    if (animate && priceEl) { priceEl.classList.remove("bump"); void priceEl.offsetWidth; priceEl.classList.add("bump"); }
  };
  teamSize.addEventListener("input", () => updateTeam(true));
  pricingLoaded.then(() => updateTeam(false));
}

/* Simulateur : panier 50 €, 1 client sur 4 non relancé, Recharge en récupère la moitié */
const simN = $("simN");
if (simN) {
  const r5 = v => Math.round(v / 5) * 5, r10 = v => Math.round(v / 10) * 10;
  const fmtE = v => v.toLocaleString("fr-FR") + " €";
  const updateSim = () => {
    const n = Number(simN.value), lostM = n * .25 * 50, gainM = lostM / 2;
    $("simNOut").textContent = n;
    $("sLostM").textContent = "≈ " + fmtE(r5(lostM));
    $("sGainM").textContent = "≈ " + fmtE(r10(gainM));
    if (PRO_M) $("sGainX").textContent = `${Math.max(1, Math.round(gainM * .25 / PRO_M))} fois son prix`;
    simN.style.setProperty("--p", ((n - 10) / 70 * 100) + "%");
  };
  simN.addEventListener("input", updateSim);
  pricingLoaded.then(updateSim);
}

/* Téléphone : points sous les cartes à faire glisser */
document.querySelectorAll(".swipe").forEach(el => {
  const dots = document.createElement("div"); dots.className = "dots-nav";
  dots.innerHTML = [...el.children].map(() => "<i></i>").join("");
  el.after(dots);
  const update = () => {
    const kids = [...el.children], mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, bd = 1e9;
    kids.forEach((k, i) => { const c = k.offsetLeft + k.offsetWidth / 2, d = Math.abs(c - mid); if (d < bd) { bd = d; best = i; } });
    [...dots.children].forEach((d, i) => d.classList.toggle("on", i === best));
  };
  el.addEventListener("scroll", update, { passive: true });
  if (el.dataset.start && matchMedia("(max-width:720px)").matches) {
    const k = el.children[Number(el.dataset.start)];
    requestAnimationFrame(() => { el.scrollLeft = k.offsetLeft - (el.clientWidth - k.offsetWidth) / 2; update(); });
  } else update();
});

/* Bouton « Commencer » toujours visible sur téléphone, entre le haut de page et l'appel final */
const mcta = $("mcta"), heroEl = document.querySelector(".hero, .phero"), finalEl = document.querySelector(".final");
if (mcta && heroEl && finalEl) {
  const toggleCta = () => {
    const past = heroEl.getBoundingClientRect().bottom < 0, atEnd = finalEl.getBoundingClientRect().top < innerHeight;
    mcta.classList.toggle("show", past && !atEnd);
  };
  addEventListener("scroll", toggleCta, { passive: true }); toggleCta();
}

/* Le badge ajouté par l'hébergeur ne doit pas cacher le bouton */
function avoidHostBadge() { const bd = $("nl-badge-frame"); document.documentElement.style.setProperty("--badge", bd && bd.offsetHeight ? "58px" : "0px"); }
new MutationObserver(avoidHostBadge).observe(document.body, { childList: true }); avoidHostBadge();

/* Menu plein écran */
const menu = $("menu"), burger = $("burger");
if (menu && burger) {
  const openMenu = () => { menu.hidden = false; document.body.classList.add("menu-on"); burger.setAttribute("aria-expanded", "true"); requestAnimationFrame(() => requestAnimationFrame(() => menu.classList.add("open"))); };
  const closeMenu = () => { menu.classList.remove("open"); document.body.classList.remove("menu-on"); burger.setAttribute("aria-expanded", "false"); setTimeout(() => { if (!menu.classList.contains("open")) menu.hidden = true; }, 300); };
  burger.addEventListener("click", openMenu);
  $("menuX").addEventListener("click", closeMenu);
  menu.querySelectorAll("a").forEach(a => a.addEventListener("click", closeMenu));
  addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) closeMenu(); });
}

/* Apparitions au défilement */
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const io = new IntersectionObserver(entries => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    en.target.classList.add("in");
    en.target.querySelectorAll(".dial").forEach(d => d.classList.add("go"));
    en.target.querySelectorAll(".count").forEach(c => reduce ? (c.textContent = c.dataset.to) : countUp(c));
    io.unobserve(en.target);
  }
}, { threshold: .18 });
document.querySelectorAll(".reveal").forEach(el => io.observe(el));

/* Constellation : vous au centre, vos clients (orange), vos prospects (bleu), et les personnes qu'ils peuvent vous présenter.
   Les estimations « par client » et « par prospect » sont celles de la vendeuse (rien n'est supposé). */
function constellation(svg, mid, tot) {
  const NS = "http://www.w3.org/2000/svg", GA = 2.39996;
  const rnd = s => { const x = Math.sin(s * 9301 + 49297) * 233280; return x - Math.floor(x); };
  const el = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  svg.innerHTML = `<defs><radialGradient id="gO" cx="35%" cy="30%"><stop offset="0" stop-color="#ffb47a"/><stop offset="1" stop-color="#ff4f1a"/></radialGradient>
    <radialGradient id="gB" cx="35%" cy="30%"><stop offset="0" stop-color="#b8bcff"/><stop offset="1" stop-color="#6066d8"/></radialGradient></defs>`;
  const far = el("g", {}), inner = el("g", { class: "pot-in" }), lines = el("g", {}), dots = el("g", {}), nodes = el("g", {});
  svg.appendChild(far); svg.appendChild(inner); [lines, dots, nodes].forEach(g => inner.appendChild(g));
  const groups = { c: [], p: [] }; let shown = 0, lastBoom = null;
  function makeGroup(kind, i) {
    const isC = kind === "c", a = i * GA + (isC ? 0 : 1.1), r = isC ? 62 + (i % 4) * 9 : 100 + (i % 3) * 8;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    const ln = el("line", { x1: 0, y1: 0, x2: x.toFixed(1), y2: y.toFixed(1), class: "ln" + (isC ? "" : " b") }); lines.appendChild(ln);
    const nd = el("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: isC ? 7 : 6, class: (isC ? "cl" : "pr") + " pop" }); nodes.appendChild(nd);
    return { isC, i, a, ln, nd, dots: [] };
  }
  function syncDots(g, want) {
    while (g.dots.length < want) {
      const j = g.dots.length, n = Math.max(want, 1), seed = g.i * 31 + j + (g.isC ? 0 : 500);
      const aa = g.a + (j - (Math.min(n, 12) - 1) / 2) * (g.isC ? .075 : .1) + (rnd(seed) - .5) * .05 + Math.floor(j / 12) * .03;
      const rr = (g.isC ? 132 : 148) + rnd(g.i * 17 + j * 7 + (g.isC ? 0 : 900)) * 46;
      const d = el("circle", { cx: (Math.cos(aa) * rr).toFixed(1), cy: (Math.sin(aa) * rr).toFixed(1), r: g.isC ? 2.6 : 2.4, class: (g.isC ? "ct" : "ctb") + " pop" });
      d.style.animationDelay = (j * 25) + "ms"; dots.appendChild(d); g.dots.push(d);
    }
    while (g.dots.length > want) g.dots.pop().remove();
  }
  function sync(kind, want, per) {
    const arr = groups[kind];
    while (arr.length < want) arr.push(makeGroup(kind, arr.length));
    while (arr.length > want) { const g = arr.pop(); g.ln.remove(); g.nd.remove(); g.dots.forEach(d => d.remove()); }
    arr.forEach(g => syncDots(g, per));
  }
  function drawBoom(on, m) {
    if (lastBoom === (on ? m : -1)) return; lastBoom = on ? m : -1;
    far.innerHTML = ""; inner.classList.toggle("small", on); if (mid) mid.classList.toggle("small", on);
    if (!on) return;
    for (let k = 0; k < Math.min(420, m); k++) {
      const a = k * GA * 1.37, rr = 150 + rnd(k * 13 + 7) * 46;
      const d = el("circle", { cx: (Math.cos(a) * rr).toFixed(1), cy: (Math.sin(a) * rr).toFixed(1), r: 1.8, class: "ct2 pop" });
      d.style.animationDelay = Math.round(rnd(k) * 600) + "ms"; far.appendChild(d);
    }
  }
  function tween(to) {
    if (!tot) return;
    const from = shown, t0 = performance.now();
    const step = t => { const k = Math.max(0, Math.min(1, (t - t0) / 500)), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); tot.textContent = v.toLocaleString("fr-FR"); if (k < 1) requestAnimationFrame(step); else shown = to; };
    requestAnimationFrame(step);
    if (mid) { mid.classList.remove("bump"); void mid.offsetWidth; mid.classList.add("bump"); }
  }
  /* c clients, p prospects, perC / perP : vos estimations ; boom : et s'ils recommandent à leur tour ? */
  return function update(c, p, perC, perP, boom) {
    sync("c", Math.min(c, 60), Math.min(perC, 15)); sync("p", Math.min(p, 40), Math.min(perP, 15));
    const net = c * perC + p * perP, second = boom ? net * perC : 0;
    drawBoom(boom && second > 0, second);
    const total = c + p + net + second;
    tween(total);
    return { net, second, total };
  };
}

const potSvg = $("potSvg");
if (potSvg) {
  const update = constellation(potSvg, document.querySelector(".pot-mid"), $("potTotal"));
  const ids = ["potC", "potP", "potK", "potQ"], v = id => Number($(id).value);
  let boom = false;
  const run = () => {
    ids.forEach(id => { $(id + "Out").textContent = v(id); const e = $(id); e.style.setProperty("--p", ((v(id) - e.min) / (e.max - e.min) * 100) + "%"); });
    const r = update(v("potC"), v("potP"), v("potK"), v("potQ"), boom), touch = r.net + r.second, nw = Math.round(touch / 10);
    $("potNet").textContent = touch.toLocaleString("fr-FR"); $("potNew").textContent = "+" + nw.toLocaleString("fr-FR"); $("potCA").textContent = "≈ " + (nw * 35).toLocaleString("fr-FR") + " €";
    $("potEst").classList.toggle("todo", !v("potK") && !v("potQ"));
    $("potNote").textContent = boom ? "Et si chaque personne présentée en parle à son tour : le bouche-à-oreille fait boule de neige. Ce sont vos estimations." : "Des hypothèses de travail, pas des moyennes garanties.";
  };
  ids.forEach(id => $(id).addEventListener("input", run));
  $("potBoom").addEventListener("click", () => {
    if (!v("potK")) { $("potK").focus(); $("potEst").classList.add("shake"); setTimeout(() => $("potEst").classList.remove("shake"), 500); return; }
    boom = !boom; $("potBoom").textContent = boom ? "↩︎ Revenir à mon cercle proche" : "✨ Et s'ils recommandent aussi ?"; run();
  });
  let started = false; const go = () => { if (!started) { started = true; run(); } };
  if ("IntersectionObserver" in window) new IntersectionObserver((en, o) => { if (en.some(x => x.isIntersecting)) { go(); o.disconnect(); } }, { threshold: .25 }).observe(potSvg); else go();
}

/* Pépite (le personnage du coach), dessiné en SVG */
function PEP_SVG(id) {
  return '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="' + id + '" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="#FFD9BD"/><stop offset=".45" stop-color="#F7924F"/><stop offset="1" stop-color="#D9581A"/></radialGradient></defs><path d="M32 8c9 0 17 4 21 12 4 7 3 16-1 23-5 8-13 11-21 11S16 51 12 44C7 36 7 27 11 19c4-7 12-11 21-11z" fill="url(#' + id + ')"/><path d="M20 17c3-3 7-4 11-4" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round" fill="none"/><g class="pe"><ellipse cx="26" cy="29" rx="2.8" ry="3.6" fill="#3A1A08"/><ellipse cx="38" cy="29" rx="2.8" ry="3.6" fill="#3A1A08"/></g><path d="M28 37q4 4 8 0" stroke="#3A1A08" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>';
}
/* La pastille « Coach » (Pépite), sur toutes les pages du site */
(function () {
  const onCoach = location.pathname.startsWith("/coach");
  const a = document.createElement("a");
  a.className = "sfab"; a.href = onCoach ? "/app/#coach" : "/coach/";
  a.setAttribute("aria-label", onCoach ? "Essayer le coach dans l'appli" : "Découvrir le coach des VDI");
  a.innerHTML = '<span class="pepf">' + PEP_SVG("pgSfab") + '</span>' + (onCoach ? "Essayer Pépite" : "Pépite");
  /* 15/12 · Pépite remplace aussi l'icône du lien « Coach » du menu */
  document.querySelectorAll("a.lk-coach").forEach(function (l) { l.innerHTML = '<span class="navpep" aria-hidden="true">' + PEP_SVG("pgNav") + '</span>Coach'; });
  document.body.appendChild(a);
})();

/* Vidéo de présentation : version verticale sur téléphone, chargée seulement au clic */
(function () {
  var v = document.getElementById("pubv"); if (!v) return;
  var mq = window.matchMedia("(max-width:640px)");
  var pick = function () { v.poster = mq.matches ? v.dataset.pv : v.dataset.ph; };
  pick(); if (mq.addEventListener) mq.addEventListener("change", function () { if (!v.src) pick(); });
  var box = v.closest(".vframe"), btn = box.querySelector(".vplay");
  btn.addEventListener("click", function () {
    v.src = mq.matches ? v.dataset.v : v.dataset.h; v.controls = true; box.classList.add("on");
    var p = v.play(); if (p && p.catch) p.catch(function () {});
  });
})();

/* ---------- Mesure anonyme du parcours : un simple compteur par étape (aucun cookie, aucun identifiant) ---------- */
window.rcTrack = function (e) {
  try {
    var body = JSON.stringify({ e: e });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/event", new Blob([body], { type: "application/json" }));
    else fetch("/api/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true });
  } catch (x) {}
};
(function () {
  if (location.pathname === "/" || location.pathname === "/index.html") window.rcTrack("site_visite");
  /* Haut de page : le nombre de clients choisi ouvre l'analyse gratuite à la bonne question */
  var card = document.getElementById("acard"); if (!card) return;
  var go = document.getElementById("acGo"), chips = card.querySelectorAll(".achips button");
  chips.forEach(function (b) {
    b.addEventListener("click", function () {
      chips.forEach(function (x) { x.classList.toggle("on", x === b); });
      go.href = "/analyse/?c=" + b.dataset.c;
    });
  });
  go.addEventListener("click", function () { window.rcTrack("analyse_cta"); });
  var fab = document.querySelector(".sfab");
  if (fab) {
    var upd = function () { fab.classList.toggle("wait", card.getBoundingClientRect().bottom > 0); };
    upd(); addEventListener("scroll", upd, { passive: true });
  }
})();

/* ---------- Recommandation : lien « ?r=CODE » (ou l'ancien « ?parrain=CODE ») ----------
   Le code est gardé 60 jours dans ce téléphone (stockage local, sans cookie) jusqu'à la création du compte. */
(function () {
  var q = new URLSearchParams(location.search);
  var c = (q.get("r") || q.get("parrain") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  if (c.length < 4) return;
  try { localStorage.setItem("recharge.parrain", c); localStorage.setItem("recharge.parrain.at", String(Date.now())); } catch (e) {}
  window.rcTrack && window.rcTrack("parrain_visite");
  var b = document.createElement("div"); b.className = "pbanner"; b.setAttribute("role", "status");
  b.innerHTML = '<span class="pb-i">🎁</span><span><b>Une personne vous recommande Recharge.</b> Votre 1er mois est offert.</span><button type="button" aria-label="Fermer">×</button>';
  b.querySelector("button").addEventListener("click", function () { b.remove(); });
  document.body.appendChild(b);
})();

/* ---------- Lead magnet : « Le Playbook de la vente directe » ----------
   S'ouvre une seule fois, quand la personne a lu environ 45 % de la page (jamais à l'arrivée), ou à la demande
   (liens #playbook ou [data-playbook]). Fermé : on ne le repropose pas avant 14 jours. Déjà reçu : plus jamais.
   Le formulaire n'inscrit à aucune lettre d'information : la case marketing est facultative et jamais précochée. */
(() => {
  const path = location.pathname;
  if (/^\/(app|analyse|stats|admin)\//.test(path)) return;
  const KEY = "recharge.playbook", SNOOZE = 14 * 864e5;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } };
  const write = v => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...v })); } catch (e) {} };
  const sessionSeen = () => { try { return sessionStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
  const page = (path.replace(/^\/|\/$/g, "").split("/")[0] || "accueil").slice(0, 30);
  const utm = new URLSearchParams(location.search).get("utm_source");
  const track = e => { try { window.rcTrack && window.rcTrack(e); } catch (x) {} };
  const escH = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let root = null, lastFocus = null, shownAt = 0, trigger = "bouton";

  const check = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#FFF1E8"/><path d="M7 12.4l3.2 3.2L17 8.8" fill="none" stroke="#FF782E" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const cover = `<div class="pbm-cover" aria-hidden="true"><svg viewBox="0 0 200 200"><defs><linearGradient id="pbmg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F59A4A"/><stop offset=".5" stop-color="#DB6578"/><stop offset="1" stop-color="#7C7CF2"/></linearGradient></defs><circle cx="100" cy="100" r="74" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="18"/><path d="M152.3 47.7A74 74 0 1 1 100 26" fill="none" stroke="url(#pbmg)" stroke-width="18" stroke-linecap="round"/></svg>
    <span class="pbm-ck">Guide pratique · 13 pages</span><b>Le Playbook de la <em>vente directe</em></b><span class="pbm-cs">Méthodes, messages types, indicateurs et plan d'action sur 30 jours</span></div>`;

  function build() {
    root = document.createElement("div");
    root.className = "pbm"; root.hidden = true;
    root.innerHTML = `<div class="pbm-bg" data-pbm-close></div>
    <div class="pbm-box" role="dialog" aria-modal="true" aria-labelledby="pbmT" aria-describedby="pbmD">
      <button type="button" class="pbm-x" data-pbm-close aria-label="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
      <div class="pbm-side">${cover}</div>
      <div class="pbm-main">
        <div class="pbm-step" data-step="form">
          <span class="pbm-k">Ressource gratuite</span>
          <h2 id="pbmT">Le Playbook de la vente directe</h2>
          <p id="pbmD">Découvrez les méthodes pour mieux fidéliser vos clients, structurer votre portefeuille et développer votre activité commerciale.</p>
          <ul class="pbm-ben">
            <li>${check}<span>Les méthodes pour améliorer votre suivi client.</span></li>
            <li>${check}<span>Les bonnes pratiques pour développer vos commandes récurrentes.</span></li>
            <li>${check}<span>Les outils pour professionnaliser votre activité.</span></li>
          </ul>
          <form class="pbm-form" novalidate>
            <div class="pbm-f"><label for="pbmP">Prénom</label><input id="pbmP" name="prenom" autocomplete="given-name" required maxlength="60" placeholder="Votre prénom"></div>
            <div class="pbm-f"><label for="pbmE">Adresse email <span>professionnelle ou personnelle</span></label><input id="pbmE" name="email" type="email" inputmode="email" autocomplete="email" required maxlength="254" placeholder="vous@exemple.fr"></div>
            <div class="pbm-hp" aria-hidden="true"><label for="pbmW">Ne pas remplir</label><input id="pbmW" name="website" tabindex="-1" autocomplete="off"></div>
            <label class="pbm-c"><input type="checkbox" name="marketing" id="pbmM"><span>J'accepte de recevoir les actualités et offres de Recharge par email (facultatif, désinscription en un clic).</span></label>
            <p class="pbm-err" role="alert" aria-live="assertive"></p>
            <button type="submit" class="pbm-go">Recevoir mon Playbook gratuitement <span aria-hidden="true">→</span></button>
            <p class="pbm-note">100 % gratuit · Sans engagement · Accès immédiat</p>
            <p class="pbm-legal">Votre prénom et votre email servent à vous envoyer le Playbook. Ils ne sont ni vendus ni partagés. <a href="/confidentialite/#playbook">Vos données et vos droits</a></p>
          </form>
        </div>
        <div class="pbm-step" data-step="ok" hidden>
          <div class="pbm-okring" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="none" stroke="#FFF1E8" stroke-width="6"/><circle class="pbm-arc" cx="32" cy="32" r="28" fill="none" stroke="#FF782E" stroke-width="6" stroke-linecap="round" transform="rotate(-90 32 32)"/><path class="pbm-tick" d="M21 33l7.5 7.5L44 25" fill="none" stroke="#1C1A22" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
          <h2 class="pbm-okt" tabindex="-1">C'est prêt !</h2>
          <p class="pbm-okd"></p>
          <a class="pbm-go pbm-dl" href="#" download>Télécharger le Playbook (PDF) <span aria-hidden="true">↓</span></a>
          <p class="pbm-note pbm-okmail"></p>
          <div class="pbm-next"><b>Envie de l'appliquer tout de suite ?</b><span>Recharge calcule la fin de chaque produit et vous dit qui relancer chaque jour.</span><a href="/app/">Essayer Recharge 7 jours</a></div>
        </div>
      </div>
    </div>`;
    document.body.appendChild(root);
    root.addEventListener("click", e => { if (e.target.closest("[data-pbm-close]")) close(); });
    root.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      if (e.key === "Tab") {   // la tabulation reste dans la fenêtre
        const f = [...root.querySelectorAll('a[href],button,input:not([tabindex="-1"]),[tabindex="0"]')].filter(x => x.offsetParent !== null);
        if (!f.length) return; const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    });
    root.querySelector(".pbm-form").addEventListener("submit", submit);
    root.querySelector(".pbm-form").addEventListener("input", e => { if (e.target.getAttribute("aria-invalid")) { e.target.removeAttribute("aria-invalid"); root.querySelector(".pbm-err").textContent = ""; } });
    root.querySelector(".pbm-dl").addEventListener("click", () => track("playbook_telecharge"));
  }

  function open(how) {
    if (!root) build();
    if (!root.hidden) return;
    trigger = how || "bouton"; lastFocus = document.activeElement; shownAt = Date.now();
    root.hidden = false; document.documentElement.classList.add("pbm-lock");
    requestAnimationFrame(() => root.classList.add("in"));
    try { sessionStorage.setItem(KEY, "1"); } catch (e) {}
    track(trigger === "scroll" ? "playbook_vue" : "playbook_ouvert");
    setTimeout(() => { const s = root.querySelector('.pbm-step:not([hidden])'); const el = s.querySelector("#pbmP") || s.querySelector(".pbm-okt"); if (el && matchMedia("(min-width: 700px)").matches) el.focus(); else root.querySelector(".pbm-x").focus(); }, 60);
  }
  function close() {
    if (!root || root.hidden) return;
    root.classList.remove("in"); document.documentElement.classList.remove("pbm-lock");
    if (!read().done) { write({ closedAt: Date.now() }); track("playbook_ferme"); }
    setTimeout(() => { root.hidden = true; }, 220);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  async function submit(e) {
    e.preventDefault();
    const f = e.target, err = f.querySelector(".pbm-err"), btn = f.querySelector(".pbm-go");
    const P = f.prenom, E = f.email, prenom = P.value.trim(), email = E.value.trim();
    [P, E].forEach(x => x.removeAttribute("aria-invalid")); err.textContent = "";
    if (!prenom) { P.setAttribute("aria-invalid", "true"); err.textContent = "Indiquez votre prénom."; return P.focus(); }
    if (!/^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]{2,}$/.test(email)) { E.setAttribute("aria-invalid", "true"); err.textContent = "Cette adresse email ne semble pas valide."; return E.focus(); }
    btn.disabled = true; const lbl = btn.innerHTML; btn.textContent = "Préparation de votre Playbook…";
    try {
      const r = await fetch("/api/playbook", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prenom, email, marketing: f.marketing.checked, website: f.website.value, elapsed: Date.now() - shownAt, source: (utm ? "utm:" + utm : page) + "/" + trigger }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.download) throw new Error(j.error || "Une erreur est survenue. Réessayez dans un instant.");
      write({ done: Date.now() }); track("playbook_inscrit");
      const ok = root.querySelector('[data-step="ok"]');
      ok.querySelector(".pbm-okt").textContent = `C'est prêt, ${prenom} !`;
      ok.querySelector(".pbm-okd").textContent = "Votre Playbook de la vente directe est disponible. Bonne lecture !";
      ok.querySelector(".pbm-okmail").innerHTML = j.emailed ? `Nous vous l'avons aussi envoyé à <b>${escH(email)}</b>.` : "Pensez à l'enregistrer sur votre téléphone ou votre ordinateur.";
      ok.querySelector(".pbm-dl").href = j.download;
      root.querySelector('[data-step="form"]').hidden = true; ok.hidden = false; root.classList.add("done");
      ok.querySelector(".pbm-okt").focus();
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.innerHTML = lbl; }
  }

  // À la demande : liens #playbook ou boutons [data-playbook]
  document.addEventListener("click", e => { const a = e.target.closest('a[href="#playbook"],a[href="/#playbook"],[data-playbook]'); if (!a) return; if (a.getAttribute("href") === "/#playbook" && path !== "/") return; e.preventDefault(); open("bouton"); });
  if (location.hash === "#playbook") { history.replaceState(null, "", path + location.search); setTimeout(() => open("lien"), 400); }

  // Automatiquement : vers 45 % de la page, une fois par visite, pas si fermé il y a moins de 14 jours, plus jamais une fois reçu
  const st = read();
  if (st.done || (st.closedAt && Date.now() - st.closedAt < SNOOZE) || sessionSeen()) return;
  // Une page peut choisir son moment : la section marquée data-playbook-moment (sur l'accueil : « 3 gestes »),
  // dès que la personne a vu la fin de la section. Sinon : vers 45 % de la page.
  const moment = document.querySelector("[data-playbook-moment]");
  const onScroll = () => {
    if (document.querySelector(".sheet-bg,.sfab.open")) return;
    let go;
    if (moment) { const r = moment.getBoundingClientRect(); go = r.top < innerHeight * .5 && r.bottom <= innerHeight + 40; }
    else { const max = document.documentElement.scrollHeight - innerHeight; if (max < 400) return; go = scrollY / max >= .45; }
    if (go) { removeEventListener("scroll", onScroll); open("scroll"); }
  };
  addEventListener("scroll", onScroll, { passive: true });
})();

/* Icônes Recharge (13/12/2026) : les emojis des pages sont remplacés par les mêmes icônes dessinées que dans l'appli.
   Les messages d'exemple (bulles WhatsApp, réponses du coach) gardent leurs emojis. */
(function () {
const ICO = {
  users: '<circle cx="9" cy="8" r="3.3"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><path d="M15.5 4.8a3.3 3.3 0 0 1 0 6.4M21 19.5c-.4-2.4-1.7-3.9-3.5-4.7"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/>',
  repeat: '<path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19l-3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5l3 3"/>',
  steps: '<path d="M4 18h5v-4h5v-4h6"/><path d="M17 7l3 3-3 3"/>',
  euro: '<path d="M17.5 6.5A6.5 6.5 0 1 0 17.5 17.5"/><path d="M5 10.5h8M5 13.5h8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  chat: '<path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.4A7.5 7.5 0 1 1 20 11.5z"/>',
  bag: '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18M12 9v11M12 9c-2-4-6-4-6-1.5S9.5 9 12 9zm0 0c2-4 6-4 6-1.5S14.5 9 12 9z"/>',
  hand: '<path d="M7 12.5l3.3-3.3a2 2 0 0 1 2.8 0l4.4 4.4M3 11l4-4 3 1M21 11l-4-4-3.5 1.2"/><path d="M7 12.5l4.5 4.5a1.6 1.6 0 0 0 2.3-2.3M10 15.5l2.6 2.6a1.6 1.6 0 0 0 2.3-2.3l-1-1M13.6 16l1.3 1.3a1.6 1.6 0 0 0 2.2-2.3l-3.6-3.6"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M7 15h4"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  check: '<path d="M4.5 12.5l4.5 4.5L19.5 6.5"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.3v.1"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.6"/><path d="M11 18h2"/>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.3"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9a4.8 4.8 0 0 1-.5 9.5z"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  home: '<path d="M4 11l8-6.5 8 6.5"/><path d="M6 9.5V20h12V9.5"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16l4-5 3 3 5-6"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.1 0-3.6 3-5.6 3.6-9.4 2.4 1.5 3.6 3.6 3.6 5.6 1-.5 1.8-1.6 2-2.9 2 1.6 3.8 4 3.8 6.7 0 3.5-2.6 6.1-6.5 6.1z"/>',
  leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19l7-7"/>',
  heart: '<path d="M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  mega: '<path d="M4 10v4h3l8 4.5V5.5L7 10z"/><path d="M18 9.5a3.5 3.5 0 0 1 0 5"/>',
  wave: '<path d="M7 13V6.5a1.5 1.5 0 0 1 3 0V11M10 10V5a1.5 1.5 0 0 1 3 0v5M13 10V6a1.5 1.5 0 0 1 3 0v6"/><path d="M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-12.4 4.4L4.3 15a1.6 1.6 0 0 1 2.4-2.1L7 13"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5v1.5A3 3 0 0 0 8 10.4M16 6h3.5v1.5a3 3 0 0 1-3.5 2.9M12 13v4M8.5 20h7M9.5 17h5"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  note: '<path d="M6 3.5h9l4 4V20.5H6z"/><path d="M14.5 3.5V8H19M9 12.5h6M9 16h4"/>',
  folder: '<path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  infinity: '<path d="M8 15.5c-2 0-3.5-1.6-3.5-3.5S6 8.5 8 8.5c3.5 0 4.5 7 8 7 2 0 3.5-1.6 3.5-3.5S18 8.5 16 8.5c-3.5 0-4.5 7-8 7z"/>',
  team: '<circle cx="12" cy="6.5" r="2.6"/><circle cx="5.5" cy="12" r="2.2"/><circle cx="18.5" cy="12" r="2.2"/><path d="M8 20c.5-3 2-4.6 4-4.6s3.5 1.6 4 4.6M2.5 20c.3-1.8 1.3-3 3-3.3M21.5 20c-.3-1.8-1.3-3-3-3.3"/>',
  smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0M9 9.8v.1M15 9.8v.1"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.3"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  map: '<path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
  flower: '<circle cx="12" cy="10" r="2.3"/><path d="M12 7.7c0-3 3.5-3 3.5-.5S13.6 9.8 12 10m0-2.3c0-3-3.5-3-3.5-.5S10.4 9.8 12 10m2.3 0c3 0 3 3.5.5 3.5S12 11.6 12 10m-2.3 0c-3 0-3 3.5-.5 3.5S12 11.6 12 10M12 12.3V21M12 18c-2 0-3.5-1-4-3"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
  meh: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 15h7M9 9.8v.1M15 9.8v.1"/>',
  sad: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 16a4.5 4.5 0 0 1 7 0M9 9.8v.1M15 9.8v.1"/>',
  party: '<path d="M4 20l4.5-12 7.5 7.5z"/><path d="M14 4.5c.5 1.5 0 3-1.5 3.5M19.5 10c-1.5-.5-3 0-3.5 1.5M17 3.5v.1M20.5 6.5v.1M20 14.5v.1"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const EMO_IC = { "😊": "smile", "🙂": "smile", "😄": "smile", "😉": "smile", "🤗": "smile", "😅": "smile", "😐": "meh", "😟": "sad", "✨": "spark", "✅": "check", "✓": "check", "✔️": "check", "🌿": "leaf", "🌱": "leaf", "🌳": "leaf", "🍂": "leaf", "🍁": "leaf", "🌾": "leaf",
  "🎁": "gift", "🌸": "flower", "💐": "flower", "🌻": "flower", "💳": "card", "📇": "card", "🤝": "hand", "💛": "heart", "🤍": "heart", "❤️": "heart", "💝": "heart", "💞": "heart", "🙏": "heart", "👋": "wave", "📱": "phone", "📲": "phone", "📞": "phone",
  "🎉": "party", "🥂": "party", "🎆": "party", "🙌": "party", "👏": "party", "💡": "bulb", "📣": "mega", "💬": "chat", "☁️": "cloud", "⚠️": "alert", "📸": "camera", "📷": "camera", "🎥": "camera", "🛍️": "bag", "🎒": "bag", "💼": "bag", "🧳": "bag", "🧺": "bag",
  "👥": "users", "👪": "users", "🕸️": "team", "🔥": "flame", "🔄": "repeat", "🔁": "repeat", "📍": "pin", "📌": "pin", "🏠": "home", "🏡": "home", "📊": "chart", "📈": "chart", "✍️": "note", "📝": "note", "📋": "note", "✎": "note", "🔒": "lock", "🔑": "lock", "🗝️": "lock",
  "🌤️": "sun", "☀️": "sun", "🌞": "sun", "❄️": "snow", "🗺️": "map", "🧭": "map", "😴": "moon", "⏳": "clock", "⏰": "clock", "⏱": "clock", "⏱️": "clock", "☕": "clock", "💾": "save", "🔎": "search", "🎯": "target", "🏁": "target", "🌟": "star", "⭐": "star", "💍": "star", "💎": "star", "🎄": "star",
  "🎙️": "mic", "💪": "bolt", "⚡": "bolt", "🔋": "bolt", "📘": "book", "📒": "book", "👤": "user", "💇": "user", "👵": "user", "🗓️": "calendar", "📅": "calendar", "📆": "calendar", "📂": "folder", "🗂️": "folder", "🚫": "ban", "✖️": "x", "✉️": "mail", "📩": "mail", "💌": "mail",
  "🏆": "trophy", "🥇": "trophy", "🤖": "spark", "🔗": "link", "➡️": "arrow", "👉": "arrow", "🚀": "arrow", "♾️": "infinity", "💸": "euro", "💶": "euro", "🏷️": "tag", "🧭": "map", "🛒": "bag", "🗣️": "chat", "❓": "chat", "📚": "book", "🧴": "bag" };
  const RE = /(?:\p{Extended_Pictographic}|[✓])(?:️|‍\p{Extended_Pictographic}️?|\p{Emoji_Modifier})*/gu;
  const SKIP = "textarea,input,script,style,.wa,.chat,.tm-chat,.bub,.msg,[data-raw]";
  const svg = n => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[n] + "</svg>";
  function run(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = []; let n;
    while ((n = w.nextNode())) { RE.lastIndex = 0; if (RE.test(n.nodeValue) && n.parentElement && !n.parentElement.closest(SKIP)) list.push(n); }
    for (const t of list) {
      const v = t.nodeValue, f = document.createDocumentFragment(); let last = 0, m; RE.lastIndex = 0;
      while ((m = RE.exec(v))) {
        if (m.index > last) f.appendChild(document.createTextNode(v.slice(last, m.index)));
        const k = EMO_IC[m[0]] || EMO_IC[m[0].replace(/️/g, "")] || EMO_IC[m[0] + "️"];
        last = m.index + m[0].length;
        if (k && ICO[k]) { const s = document.createElement("span"); s.className = "icn icn-" + k; s.innerHTML = svg(k); f.appendChild(s); }
        else if (v[last] === " ") last++;
      }
      if (last < v.length) f.appendChild(document.createTextNode(v.slice(last)));
      t.replaceWith(f);
    }
  }
  const go = () => { run(document.body); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(x => { if (x.nodeType === 1 && !x.closest(SKIP)) run(x); }))).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})();
