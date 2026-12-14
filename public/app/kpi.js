/* Recharge · indicateurs (KPI) calculés à partir des vraies données de l'appli. Fonctions pures, testées : node tests/run-kpi.mjs
   Règle : jamais de chiffre inventé. Quand le calcul n'a pas de base (dénominateur nul), la valeur est null
   et l'écran affiche « Données insuffisantes ».
   Dates au format AAAA-MM-JJ. Une période = [from, to[ (to exclu). La période précédente a la même durée, juste avant.

   Définitions (affichées aussi dans l'appli, bouton « i ») :
   - Client actif à une date : au moins une vente dans les 365 jours qui précèdent cette date.
   - Nouveaux clients : clients dont la toute première vente tombe dans la période.
   - Taux de fidélisation : clients actifs au début ET à la fin de la période / clients actifs au début.
   - Taux de réachat : clients dont un produit se terminait dans la période et qui ont racheté (vente après celle-là, avant la fin de période)
     / clients dont un produit se terminait dans la période.
   - Taux de relance effectuée : produits arrivés à leur fin dans la période et relancés au plus tard 3 jours après la fin
     / produits arrivés à leur fin dans la période.
   - Clients inactifs : clients sans vente depuis plus de 180 jours à la fin de la période.
   - Chiffre d'affaires : somme prix × quantité des ventes de la période (les ventes sans prix sont comptées à part).
   - Panier moyen : chiffre d'affaires / nombre de commandes avec prix (une commande = un même orderId, sinon une vente).
   - Prospects ajoutés, devenus clients : par date de création, par date de conversion.
   - Taux de conversion : prospects devenus clients dans la période / (prospects ouverts au début + prospects ajoutés dans la période). */
(function (root) {
  const D = 864e5;
  const parse = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const add = (s, n) => iso(parse(s) + n * D);
  const days = (a, b) => Math.round((parse(a) - parse(b)) / D);
  const rate = (num, den) => den > 0 ? num / den : null;
  const RELANCE_GRACE = 3, ACTIVE_DAYS = 365, INACTIVE_DAYS = 180;
  const OUT = ["gen", "care", "relance", "pcontact", "suivi", "bouche", "news", "promo", "hint", "wake", "gift", "occasion"];

  /* 7 j, 30 j, 90 j, 12 mois, jusqu'à aujourd'hui compris */
  const PERIODS = { "7": 7, "30": 30, "90": 90, "365": 365 };
  function period(key, today) {
    const n = PERIODS[key] || 30, to = add(today, 1), from = add(to, -n);
    return { key: String(key), n, from, to, prevFrom: add(from, -n), prevTo: from };
  }

  function salesBy(d) {
    const m = new Map();
    for (const s of d.sales || []) { if (!s || !s.clientId || !s.date) continue; (m.get(s.clientId) || m.set(s.clientId, []).get(s.clientId)).push(s); }
    for (const l of m.values()) l.sort((a, b) => a.date.localeCompare(b.date));
    return m;
  }
  const activeAt = (list, at) => list.some(s => s.date < at && days(at, s.date) <= ACTIVE_DAYS);

  function clients(d, from, to) {
    const by = salesBy(d), ids = [...by.keys()];
    const known = (d.clients || []).filter(c => (c.createdAt || (by.get(c.id) || [{}])[0].date || "0000") < to);
    const activeStart = ids.filter(id => activeAt(by.get(id), from));
    const activeEnd = ids.filter(id => activeAt(by.get(id), to));
    const kept = activeStart.filter(id => activeAt(by.get(id), to));
    const fresh = ids.filter(id => { const f = by.get(id)[0].date; return f >= from && f < to; });
    const inactive = ids.filter(id => { const l = by.get(id).filter(s => s.date < to); return l.length && days(to, l[l.length - 1].date) > INACTIVE_DAYS; });
    // réachat
    let elig = 0, again = 0;
    for (const id of ids) {
      const l = by.get(id), ending = l.filter(s => s.end && s.end >= from && s.end < to);
      if (!ending.length) continue; elig++;
      const first = ending[0];
      if (l.some(s => s.date > first.date && s.date < to)) again++;
    }
    // relances faites dans les temps
    const ev = d.events || [];
    let due = 0, onTime = 0;
    for (const s of d.sales || []) {
      if (!s.end || s.end < from || s.end >= to) continue;
      due++;
      const limit = add(s.end, RELANCE_GRACE);
      const done = (s.relancedAt && String(s.relancedAt).slice(0, 10) <= limit) ||
        ev.some(e => e.saleId === s.id && (e.type === "relance" || e.type === "hint" || e.type === "gen") && !e.skip && e.date <= limit);
      if (done) onTime++;
    }
    // chiffre d'affaires
    const inP = (d.sales || []).filter(s => s.date >= from && s.date < to);
    const priced = inP.filter(s => +s.price > 0);
    const ca = priced.reduce((t, s) => t + (+s.price) * (+s.qty || 1), 0);
    const orders = new Set(priced.map(s => s.orderId || s.id)).size;
    return {
      total: known.length, active: activeEnd.length, fresh: fresh.length, inactive: inactive.length,
      retention: rate(kept.length, activeStart.length), activeStart: activeStart.length,
      rebuy: rate(again, elig), rebuyBase: elig,
      relance: rate(onTime, due), relanceBase: due,
      ca: priced.length ? Math.round(ca * 100) / 100 : null, basket: orders ? Math.round(ca / orders * 100) / 100 : null,
      salesN: inP.length, noPrice: inP.length - priced.length
    };
  }

  function prospects(d, from, to) {
    const P = d.prospects || [], ev = d.events || [];
    const wonAt = x => { const e = ev.find(e => e.type === "pclient" && e.prospectId === x.id); return e ? e.date : x.status === "client" ? (x.wonAt || null) : null; };
    const openAt = (x, at) => (x.createdAt || "0000") < at && !(wonAt(x) && wonAt(x) < at) && x.status !== "lost";
    const added = P.filter(x => x.createdAt && x.createdAt >= from && x.createdAt < to).length;
    const won = P.filter(x => { const w = wonAt(x); return w && w >= from && w < to; }).length;
    const openStart = P.filter(x => openAt(x, from)).length;
    const contacted = new Set(ev.filter(e => e.prospectId && OUT.includes(e.type) && !e.skip && e.date >= from && e.date < to).map(e => e.prospectId)).size;
    const open = P.filter(x => x.status === "open");
    return { open: open.length, added, won, contacted, conversion: rate(won, openStart + added), base: openStart + added,
      noNext: open.filter(x => !x.next).length, late: open.filter(x => x.next && x.next < add(to, -1)).length };
  }

  /* D'où viennent mes clients : prospects ajoutés dans la période, par source, et combien sont devenus clients (à ce jour).
     Source, dans cet ordre : recommandation (recommandé par quelqu'un, ou bouche-à-oreille), contenu (a répondu à une publication),
     chaud (un proche), tiède (par quelqu'un ou en ligne), froid (inconnu), non renseigné. Taux affiché seulement à partir de 5 prospects. */
  const SRC = ["reco", "post", "w", "t", "f", "na"];
  const srcOf = x => (x.referredBy || x.referredByName || x.where === "bao" || x.src === "reco") ? "reco" : (x.src === "post" || x.where === "post") ? "post" : ["w", "t", "f"].includes(x.mkt) ? x.mkt : "na";
  function sources(d, from, to) {
    const ev = d.events || [], won = new Set(ev.filter(e => e.type === "pclient" && e.prospectId).map(e => e.prospectId));
    const out = {}; for (const k of SRC) out[k] = { added: 0, won: 0, conversion: null };
    for (const x of d.prospects || []) {
      if (x.example || !x.createdAt || x.createdAt < from || x.createdAt >= to) continue;
      const o = out[srcOf(x)]; o.added++; if (x.status === "client" || won.has(x.id)) o.won++;
    }
    for (const k of SRC) out[k].conversion = out[k].added >= 5 ? rate(out[k].won, out[k].added) : null;
    return out;
  }

  /* Série pour les courbes : n tranches égales sur la période (jours, semaines ou mois selon la durée) */
  function series(d, from, to, metric) {
    const n = days(to, from), step = n <= 7 ? 1 : n <= 31 ? 7 : n <= 92 ? 14 : 30.4, out = [];
    let a = from;
    while (a < to) {
      const b = step === 30.4 ? (() => { const t = new Date(parse(a)); t.setUTCMonth(t.getUTCMonth() + 1); return iso(t.getTime()) > to ? to : iso(t.getTime()); })() : (add(a, step) > to ? to : add(a, step));
      out.push({ from: a, to: b, v: metric(d, a, b) }); a = b;
    }
    return out;
  }
  const M = {
    ca: (d, a, b) => (d.sales || []).filter(s => s.date >= a && s.date < b && +s.price > 0).reduce((t, s) => t + (+s.price) * (+s.qty || 1), 0),
    sales: (d, a, b) => (d.sales || []).filter(s => s.date >= a && s.date < b).length,
    fresh: (d, a, b) => clients(d, a, b).fresh,
    prospects: (d, a, b) => (d.prospects || []).filter(x => x.createdAt && x.createdAt >= a && x.createdAt < b).length
  };

  /* Variation par rapport à la période précédente (null si rien à comparer) */
  const delta = (cur, prev) => cur == null || prev == null ? null : prev === 0 ? (cur === 0 ? 0 : null) : (cur - prev) / Math.abs(prev);

  /* Briefing : constats chiffrés, sans IA, à partir des données. Chaque carte : raison, chiffre, priorité, action. */
  function briefing(d, today, opts) {
    const o = opts || {}, out = [], soon = add(today, 7), relDays = o.relanceDays || 5;
    const ending = (d.sales || []).filter(s => s.end && s.end >= today && s.end <= soon && (s.status === "open" || !s.status) && !s.relancedAt);
    if (ending.length) out.push({ k: "rebuy", prio: 1, n: ending.length, ico: "repeat",
      t: `${ending.length} ${ending.length > 1 ? "clients arrivent" : "client arrive"} au bout de son produit cette semaine`,
      why: "Produits dont la fin estimée tombe dans les 7 prochains jours, pas encore relancés.", act: "Voir le plan du jour", go: "today" });
    const late = (d.sales || []).filter(s => s.end && days(today, s.end) > relDays && days(today, s.end) <= 60 && (s.status === "open" || !s.status) && !s.relancedAt);
    if (late.length) out.push({ k: "late", prio: 1, n: late.length, ico: "alert",
      t: `${late.length} ${late.length > 1 ? "relances en retard" : "relance en retard"}`,
      why: `Produits terminés depuis plus de ${relDays} jours, sans relance notée.`, act: "Relancer maintenant", go: "today" });
    const P = d.prospects || [], lastAdd = P.map(x => x.createdAt || "").filter(Boolean).sort().pop();
    if (P.length && lastAdd && days(today, lastAdd) >= 14) out.push({ k: "noprospect", prio: 2, n: days(today, lastAdd), ico: "search",
      t: `Aucun nouveau prospect depuis ${days(today, lastAdd)} jours`,
      why: `Dernier prospect ajouté le ${lastAdd.split("-").reverse().join("/")}.`, act: "Ajouter un prospect", go: "prospects" });
    const stale = P.filter(x => x.status === "open" && (!x.next || days(today, x.next) > 14));
    if (stale.length) out.push({ k: "stale", prio: 2, n: stale.length, ico: "clock",
      t: `${stale.length} ${stale.length > 1 ? "prospects sans suivi" : "prospect sans suivi"}`,
      why: "Prospects en cours sans prochaine date, ou avec une date dépassée de plus de 14 jours.", act: "Voir mes prospects", go: "prospects" });
    const cur = clients(d, add(today, -29), add(today, 1)).relance, prev = clients(d, add(today, -59), add(today, -29)).relance;
    if (cur != null && prev != null && prev - cur >= .15) out.push({ k: "relrate", prio: 2, n: Math.round(cur * 100), ico: "chart",
      t: `Votre taux de relance baisse : ${Math.round(cur * 100)} % contre ${Math.round(prev * 100)} % le mois d'avant`,
      why: "Produits arrivés à leur fin et relancés dans les 3 jours, 30 derniers jours contre les 30 d'avant.", act: "Voir mes indicateurs", go: "results" });
    return out.sort((a, b) => a.prio - b.prio);
  }

  /* Doublons : même téléphone (chiffres), même email, ou même nom normalisé */
  const normName = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const digits = s => String(s || "").replace(/\D/g, "").replace(/^33/, "0").slice(-9);
  function findDup(d, x, skipId) {
    const n = normName(x.name), p = digits(x.phone), e = String(x.email || "").trim().toLowerCase();
    const pool = (d.clients || []).map(c => ({ ...c, kind: "client" })).concat((d.prospects || []).map(c => ({ ...c, kind: "prospect" })));
    return pool.find(c => c.id !== skipId && ((p && p.length >= 9 && digits(c.phone) === p) || (e && String(c.email || "").trim().toLowerCase() === e) || (n && n.includes(" ") && normName(c.name) === n))) || null;
  }

  root.KPI = { period, clients, prospects, sources, srcOf, SRC, series, M, delta, briefing, findDup, add, days, PERIODS };
})(typeof window !== "undefined" ? window : globalThis);
