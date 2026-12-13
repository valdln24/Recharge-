/* Indicateurs d'équipe sur 7, 30 et 90 jours, et la période d'avant pour comparer : des totaux seulement, jamais un nom.
   [relances, prospections, ventes, CA, nouveaux contacts, recommandations, jours de plan terminé, jours actifs] puis les mêmes pour la période précédente */
export function memberPeriods(d, T) {
  const OUT_TYPES = ["gen", "care", "relance", "pcontact", "suivi", "bouche", "news", "promo", "hint", "wake", "gift", "occasion"];   // même liste que worker/index.js
  const real = a => (Array.isArray(a) ? a : []).filter(x => x && !x.example), day = ms => new Date(ms).toISOString().slice(0, 10);
  const ev = real(d.events).filter(e => !e.skip), sales = real(d.sales), dl = d.dayLog && typeof d.dayLog === "object" ? d.dayLog : {};
  const born = real(d.clients).concat(real(d.prospects)).map(x => String(x.createdAt || "").slice(0, 10));
  const dev = e => ["pcontact", "gen", "bouche"].includes(e.type);
  const calc = (from, to) => {   // [from ; to[
    const inR = x => x && x >= from && x < to, sl = sales.filter(x => inR(x.date)), act = new Set();
    ev.forEach(e => { if (OUT_TYPES.includes(e.type) && inR(e.date)) act.add(e.date); }); sl.forEach(x => act.add(x.date)); born.forEach(x => { if (inR(x)) act.add(x); });
    let full = 0; for (const [k, v] of Object.entries(dl)) if (inR(k) && Array.isArray(v) && v[1] > 0 && v[0] >= v[1]) full++;
    return [ev.filter(e => OUT_TYPES.includes(e.type) && !dev(e) && inR(e.date)).length, ev.filter(e => dev(e) && inR(e.date)).length, sl.length,
      Math.round(sl.reduce((t, x) => t + (+x.price || 0) * (+x.qty || 1), 0)), born.filter(inR).length, ev.filter(e => e.type === "bouche" && inR(e.date)).length, full, act.size];
  };
  const end = day(T + 864e5), out = {};
  for (const n of [7, 30, 90]) { const a = day(T - (n - 1) * 864e5), b = day(T - (2 * n - 1) * 864e5); out[n] = calc(a, end).concat(calc(b, a)); }
  return out;
}
