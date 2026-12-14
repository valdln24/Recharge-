// Tests des indicateurs (public/app/kpi.js) : node tests/run-kpi.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const ctx = { globalThis: {} }; ctx.globalThis = ctx;
vm.runInNewContext(readFileSync(new URL("../public/app/kpi.js", import.meta.url), "utf8"), ctx);
const K = ctx.KPI;
let ok = 0; const t = (name, fn) => { fn(); ok++; console.log("ok ·", name); };

const d = {
  clients: [{ id: "a", createdAt: "2025-01-01" }, { id: "b", createdAt: "2026-11-20" }, { id: "c", createdAt: "2025-02-01" }],
  sales: [
    { id: "s1", clientId: "a", date: "2026-10-01", end: "2026-11-15", price: 20, qty: 2, orderId: "o1" },
    { id: "s1b", clientId: "a", date: "2026-10-01", end: "2026-11-15", price: 10, qty: 1, orderId: "o1" },
    { id: "s2", clientId: "a", date: "2026-11-20", end: "2026-12-20", price: 30, qty: 1, status: "open" },
    { id: "s3", clientId: "b", date: "2026-11-25", end: "2026-12-10", price: 0, status: "open" },
    { id: "s4", clientId: "c", date: "2025-03-01", end: "2025-04-01", price: 15 }
  ],
  events: [{ type: "relance", saleId: "s1", date: "2026-11-16" }],
  prospects: [{ id: "p1", createdAt: "2026-11-05", status: "client" }, { id: "p2", createdAt: "2026-11-10", status: "open", next: "2026-11-12" }, { id: "p3", createdAt: "2026-09-01", status: "open" }]
};
d.events.push({ type: "pclient", prospectId: "p1", date: "2026-11-25" });

t("période de 30 jours, to exclu, période précédente juste avant", () => {
  const p = K.period("30", "2026-12-13");
  assert.equal(p.to, "2026-12-14"); assert.equal(p.from, "2026-11-14"); assert.equal(p.prevTo, "2026-11-14"); assert.equal(p.prevFrom, "2026-10-15");
});
t("clients : nouveaux, actifs, inactifs, CA, panier", () => {
  const r = K.clients(d, "2026-11-14", "2026-12-14");
  assert.equal(r.fresh, 1);           // b
  assert.equal(r.active, 2);          // a, b (c : dernière vente en 2025-03, plus de 365 j)
  assert.equal(r.inactive, 1);        // c
  assert.equal(r.ca, 30);             // s2 seulement (s3 sans prix)
  assert.equal(r.noPrice, 1);
  assert.equal(r.basket, 30);
});
t("fidélisation : actifs au début et à la fin / actifs au début", () => {
  const r = K.clients(d, "2026-11-14", "2026-12-14");
  assert.equal(r.activeStart, 1); assert.equal(r.retention, 1);   // a actif au début et à la fin
});
t("réachat : produit fini dans la période puis nouvelle vente", () => {
  const r = K.clients(d, "2026-11-14", "2026-12-14");
  assert.equal(r.rebuyBase, 2);   // a (s1 fin 15/11), b (s3 fin 10/12)
  assert.equal(r.rebuy, .5);      // a a racheté le 20/11
});
t("relance effectuée : dans les 3 jours après la fin", () => {
  const r = K.clients(d, "2026-11-14", "2026-12-14");
  assert.equal(r.relanceBase, 3);           // s1, s1b, s3
  assert.equal(Math.round(r.relance * 100), 33);   // seule s1 relancée à temps
});
t("données insuffisantes : null quand rien à mesurer", () => {
  const r = K.clients({ clients: [], sales: [], events: [] }, "2026-11-14", "2026-12-14");
  assert.equal(r.retention, null); assert.equal(r.rebuy, null); assert.equal(r.relance, null); assert.equal(r.ca, null); assert.equal(r.basket, null);
});
t("prospects : ajoutés, convertis, conversion, sans suite", () => {
  const r = K.prospects(d, "2026-11-01", "2026-12-01");
  assert.equal(r.added, 2); assert.equal(r.won, 1); assert.equal(r.base, 3); assert.equal(Math.round(r.conversion * 100), 33);
  assert.equal(r.noNext, 1);
});
t("variation : null sans base, 0 si rien des deux côtés", () => {
  assert.equal(K.delta(10, 5), 1); assert.equal(K.delta(5, 0), null); assert.equal(K.delta(0, 0), 0); assert.equal(K.delta(null, 3), null);
});
t("série : tranches qui couvrent toute la période", () => {
  const s = K.series(d, "2026-11-14", "2026-12-14", K.M.ca);
  assert.equal(s[0].from, "2026-11-14"); assert.equal(s[s.length - 1].to, "2026-12-14");
  assert.equal(s.reduce((x, y) => x + y.v, 0), 30);
});
t("briefing : constats chiffrés seulement quand les données le disent", () => {
  const b = K.briefing(d, "2026-12-13", { relanceDays: 5 });
  assert.ok(b.find(x => x.k === "rebuy" && x.n === 1));       // s2 finit le 20/12
  assert.ok(b.find(x => x.k === "stale"));                     // p2 date dépassée, p3 sans date
  assert.equal(K.briefing({ clients: [], sales: [], events: [], prospects: [] }, "2026-12-13").length, 0);
});
t("doublons : téléphone, email, nom complet", () => {
  const dd = { clients: [{ id: "x", name: "Marie Dupont", phone: "06 12 34 56 78", email: "m@ex.fr" }], prospects: [] };
  assert.ok(K.findDup(dd, { name: "Autre", phone: "+33612345678" }));
  assert.ok(K.findDup(dd, { name: "Autre", email: "M@ex.fr " }));
  assert.ok(K.findDup(dd, { name: "marie dupont" }));
  assert.equal(K.findDup(dd, { name: "Marie" }), null);   // un prénom seul ne suffit pas
});
t("sources : recommandation, contenu, chaud, tiède, froid", () => {
  const P = [{ id: "r1", createdAt: "2026-11-02", referredByName: "Léa", status: "client" }, { id: "c1", createdAt: "2026-11-03", src: "post", mkt: "f" },
    { id: "w1", createdAt: "2026-11-04", mkt: "w" }, { id: "f1", createdAt: "2026-11-05", mkt: "f" }, { id: "x1", createdAt: "2026-10-01", mkt: "f" }, { id: "e1", createdAt: "2026-11-06", mkt: "f", example: true }];
  for (let n = 0; n < 5; n++) P.push({ id: "t" + n, createdAt: "2026-11-1" + n, mkt: "t" });
  const r = K.sources({ prospects: P, events: [{ type: "pclient", prospectId: "t1", date: "2026-11-20" }] }, "2026-11-01", "2026-12-01");
  assert.equal(r.reco.added, 1); assert.equal(r.reco.won, 1); assert.equal(r.reco.conversion, null);
  assert.equal(r.post.added, 1); assert.equal(r.w.added, 1); assert.equal(r.f.added, 1);
  assert.equal(r.t.added, 5); assert.equal(r.t.won, 1); assert.equal(r.t.conversion, 0.2);
});
console.log(`\n${ok} tests réussis`);
