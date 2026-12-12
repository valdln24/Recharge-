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
    if (per) per.innerHTML = `Équipe de ${n} : <b>${eur(total)}</b>/mois au total, soit ${eur(TEAM_PER)} par personne`;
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

/* La pastille « Coach », sur toutes les pages du site */
(function () {
  const onCoach = location.pathname.startsWith("/coach");
  const a = document.createElement("a");
  a.className = "sfab"; a.href = onCoach ? "/app/#coach" : "/coach/";
  a.setAttribute("aria-label", onCoach ? "Essayer le coach dans l'appli" : "Découvrir le coach des VDI");
  a.innerHTML = '<span><svg viewBox="40 40 120 120" aria-hidden="true"><defs><linearGradient id="rgSfab" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F59A4A"/><stop offset=".5" stop-color="#DB6578"/><stop offset="1" stop-color="#7C7CF2"/></linearGradient></defs><path d="M122.4 66.9A44 44 0 1 1 81.4 65.1" fill="none" stroke="url(#rgSfab)" stroke-width="17"/><path d="M66.5 47.5L101 52.5L80.5 80Z" fill="#7B83F6" stroke="#7B83F6" stroke-width="3" stroke-linejoin="round"/><path d="M109 76L84 111H99L91 136L118 99H103Z" fill="#111111" stroke="#111111" stroke-width="3" stroke-linejoin="round"/></svg></span>' + (onCoach ? "Essayer" : "Coach");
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
