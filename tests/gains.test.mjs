// Tests du programme de recommandation (25 %). Lancer depuis la racine : node tests/run-gains.mjs
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { splitGain, onInvoicePaid, onInvoiceCreated, onRefund, gainsSweep, recSummary, ibanOk } from "../worker/gains.js";

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, plan TEXT, pay_status TEXT, referred_by TEXT, stripe_customer TEXT, stripe_sub TEXT, display_name TEXT, created_at INTEGER)");
  db.exec(readFileSync("migrations/0029_recommandation.sql", "utf8"));
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { raw: db, prepare: sql => wrap(sql) };
}
const user = (db, id, o = {}) => db.raw.prepare("INSERT INTO users (id, email, plan, referred_by, stripe_customer, stripe_sub, created_at) VALUES (?, ?, ?, ?, ?, ?, 0)")
  .run(id, o.email || id + "@ex.fr", o.plan || "pro", o.ref || null, o.cus || "cus_" + id, o.sub === undefined ? "sub_" + id : o.sub);
const inv = (id, cus, amount, interval = "month", charge) => ({ id, customer: cus, amount_paid: amount, charge: charge || "ch_" + id, lines: { data: [{ price: { recurring: { interval } } }] } });
const gains = db => db.raw.prepare("SELECT * FROM gains ORDER BY part").all();
const T0 = Date.UTC(2026, 11, 12);
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log("ok  " + name); };

await t("prix réservé (4,90 € ou code privé) : pas de 25 %", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "B", { ref: "A" });
  const low = { id: "inL", customer: "cus_B", amount_paid: 490, charge: "ch_L", lines: { data: [{ price: { unit_amount: 490, recurring: { interval: "month" } } }] } };
  assert.match((await onInvoicePaid(env, low, { now: T0, noMail: true })).skip, /prix réservé/);
  const mk = { id: "inM", customer: "cus_B", amount_paid: 1990, charge: "ch_M", subscription_details: { metadata: { reserved: "1" } }, lines: { data: [{ price: { unit_amount: 1990, recurring: { interval: "month" } } }] } };
  assert.match((await onInvoicePaid(env, mk, { now: T0, noMail: true })).skip, /prix réservé/);
  const yr = { id: "inY", customer: "cus_B", amount_paid: 4900, charge: "ch_Y", lines: { data: [{ price: { unit_amount: 4900, recurring: { interval: "year" } } }] } };
  assert.match((await onInvoicePaid(env, yr, { now: T0, noMail: true })).skip, /prix réservé/);
  assert.equal(gains(db).length, 0);
  const fond = { id: "inF", customer: "cus_B", amount_paid: 1290, charge: "ch_F", lines: { data: [{ price: { unit_amount: 1990, recurring: { interval: "month" } } }] } };   // prix fondateur = coupon sur le prix normal : gain gardé
  await onInvoicePaid(env, fond, { now: T0, noMail: true }); assert.equal(gains(db).length, 1);
});
await t("25 % d'un paiement mensuel", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "B", { ref: "A" });
  await onInvoicePaid(env, inv("in1", "cus_B", 1990), { now: T0, noMail: true });
  const g = gains(db); assert.equal(g.length, 1); assert.equal(g[0].montant, 498); assert.equal(g[0].beneficiaire_id, "A"); assert.equal(g[0].statut, "en_attente");
  await onInvoicePaid(env, inv("in1", "cus_B", 1990), { now: T0, noMail: true });   // webhook reçu deux fois
  assert.equal(gains(db).length, 1);
});
await t("mois offert (0 €) : aucun gain", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "B", { ref: "A" });
  const r = await onInvoicePaid(env, inv("in0", "cus_B", 0), { now: T0, noMail: true });
  assert.ok(r.skip); assert.equal(gains(db).length, 0);
});
await t("abonnement annuel : 12 parts mensuelles", async () => {
  const p = splitGain(19900, "year"); assert.equal(p.length, 12); assert.equal(p.reduce((s, x) => s + x.montant, 0), 4975);
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "B", { ref: "A" });
  await onInvoicePaid(env, inv("iny", "cus_B", 19900, "year"), { now: T0, noMail: true });
  const g = gains(db); assert.equal(g.length, 12); assert.ok(g[11].available_at > g[0].available_at + 300 * 864e5);
});
await t("crédit plafonné au montant de la facture, le surplus passe à verser", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); ["B", "C", "D"].forEach(x => user(db, x, { ref: "A" }));
  for (const x of ["B", "C", "D"]) await onInvoicePaid(env, inv("in" + x, "cus_" + x, 1990), { now: T0, noMail: true });
  const r = await onInvoiceCreated(env, { id: "inA", status: "draft", customer: "cus_A", subscription: "sub_A", total: 890 }, { now: T0 + 1, dry: true });
  assert.equal(r.credit, 890); assert.equal(r.toPay, 498 * 3 - 890);
  const g = db.raw.prepare("SELECT statut, SUM(montant) s FROM gains GROUP BY statut").all();
  const by = Object.fromEntries(g.map(x => [x.statut, x.s]));
  assert.equal(by.applique_abonnement, 890); assert.equal(by.a_verser, 498 * 3 - 890); assert.equal(by.en_attente, undefined);
});
await t("remboursement : le gain est annulé", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "B", { ref: "A" });
  await onInvoicePaid(env, inv("inR", "cus_B", 1990, "month", "ch_R"), { now: T0, noMail: true });
  const r = await onRefund(env, { chargeId: "ch_R" }, { now: T0, dry: true });
  assert.equal(r.cancelled, 1); assert.equal(gains(db)[0].statut, "annule");
});
await t("pas d'auto-recommandation (même email, même carte)", async () => {
  const db = d1(), env = { DB: db }; user(db, "A", { email: "x@ex.fr" }); user(db, "B", { ref: "A", email: "x@ex.fr" });
  assert.equal((await onInvoicePaid(env, inv("inS", "cus_B", 1990), { now: T0, noMail: true })).skip, "auto-recommandation");
  const db2 = d1(), env2 = { DB: db2 }; user(db2, "A"); user(db2, "B", { ref: "A" });
  db2.raw.prepare("UPDATE users SET card_fp = 'fp1' WHERE id = 'A'").run();
  assert.equal((await onInvoicePaid(env2, inv("inS2", "cus_B", 1990), { now: T0, noMail: true, fingerprint: "fp1" })).skip, "auto-recommandation");
  assert.equal(gains(db).length + gains(db2).length, 0);
});
await t("une seule personne bénéficiaire, fixée au premier paiement", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "Z"); user(db, "B", { ref: "A" });
  await onInvoicePaid(env, inv("i1", "cus_B", 1990), { now: T0, noMail: true });
  db.raw.prepare("UPDATE users SET referred_by = 'Z' WHERE id = 'B'").run();   // déplacé dans l'organigramme
  await onInvoicePaid(env, inv("i2", "cus_B", 1990), { now: T0, noMail: true });
  assert.deepEqual([...new Set(gains(db).map(g => g.beneficiaire_id))], ["A"]);
});
await t("un seul niveau", async () => {
  const db = d1(), env = { DB: db }; user(db, "A"); user(db, "B", { ref: "A" }); user(db, "C", { ref: "B" });
  await onInvoicePaid(env, inv("iC", "cus_C", 1990), { now: T0, noMail: true });
  const g = gains(db); assert.equal(g.length, 1); assert.equal(g[0].beneficiaire_id, "B");
});
await t("bénéficiaire sans abonnement : gardé 30 jours puis annulé", async () => {
  const db = d1(), env = { DB: db }; user(db, "A", { plan: "free", sub: null }); user(db, "B", { ref: "A" });
  await onInvoicePaid(env, inv("iP", "cus_B", 1990), { now: T0, noMail: true });
  await gainsSweep(env, { now: T0 + 10 * 864e5 }); assert.equal(gains(db)[0].statut, "en_attente");
  await gainsSweep(env, { now: T0 + 31 * 864e5 }); assert.equal(gains(db)[0].statut, "annule");
});
await t("accès offert (pas de facture) : les gains passent à verser", async () => {
  const db = d1(), env = { DB: db }; user(db, "A", { plan: "offert", sub: null }); user(db, "B", { ref: "A" });
  await onInvoicePaid(env, inv("iO", "cus_B", 1990), { now: T0, noMail: true });
  await gainsSweep(env, { now: T0 + 1 }); assert.equal(gains(db)[0].statut, "a_verser");
  const s = await recSummary(env, { id: "A" }, { now: T0 + 2 }); assert.equal(s.toPay, 498); assert.equal(s.people.length, 1);
});
await t("IBAN : contrôle mod-97", async () => {
  assert.equal(ibanOk("FR76 3000 6000 0112 3456 7890 189"), "FR7630006000011234567890189");
  assert.equal(ibanOk("FR76 3000 6000 0112 3456 7890 188"), null);
});
console.log(`\n${n} tests réussis`);
