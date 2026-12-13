// Indicateurs d'équipe 7/30/90 jours (worker/periods.js)
import { memberPeriods } from "../worker/periods.js";
let ok = 0, ko = 0; const t = (n, c) => { if (c) ok++; else { ko++; console.log("ÉCHEC", n); } };
const T = Date.parse("2026-12-13T12:00:00Z"), d = n => new Date(T - n * 864e5).toISOString().slice(0, 10);
const data = {
  events: [{ type: "relance", date: d(0) }, { type: "relance", date: d(10) }, { type: "pcontact", date: d(2) }, { type: "bouche", date: d(40) }, { type: "relance", date: d(100), }, { type: "relance", date: d(3), example: true }],
  sales: [{ date: d(1), price: 30, qty: 2 }, { date: d(35), price: 50 }, { date: d(120), price: 10 }],
  clients: [{ createdAt: d(5) }, { createdAt: d(60) }], prospects: [{ createdAt: d(20) }],
  dayLog: { [d(0)]: [5, 5], [d(1)]: [2, 5], [d(8)]: [3, 3], [d(45)]: [4, 4] } };
const p = memberPeriods(data, T);
t("7 j : relances", p[7][0] === 1); t("7 j : prospection", p[7][1] === 1); t("7 j : ventes, CA", p[7][2] === 1 && p[7][3] === 60);
t("7 j : nouveaux contacts", p[7][4] === 1); t("7 j : plans terminés", p[7][6] === 1); t("7 j : jours actifs", p[7][7] === 4);
t("7 j précédents : plan", p[7][8 + 6] === 1 && p[7][8 + 0] === 1);
t("30 j : relances", p[30][0] === 2); t("30 j : nouveaux", p[30][4] === 2);
t("30 j précédents : reco, ventes", p[30][8 + 5] === 1 && p[30][8 + 2] === 1 && p[30][8 + 3] === 50);
t("90 j : tout", p[90][0] === 2 && p[90][2] === 2 && p[90][6] === 3 && p[90][4] === 3);
t("90 j précédents", p[90][8 + 0] === 1 && p[90][8 + 2] === 1);
t("exemples ignorés", p[7][0] === 1);
console.log(`${ok} réussis, ${ko} en échec`); if (ko) process.exit(1);
