// Tests du moteur « Trouver » (worker/prospect-search.js) avec une réponse simulée de l'annuaire public.
import { prospectSearch, score, SCORE_W } from "../worker/prospect-search.js";
let ok = 0, ko = 0;
const t = (name, cond) => { if (cond) ok++; else { ko++; console.log("ÉCHEC", name); } };
const u = new URL("https://x/api/prospect/search?m=beaute&where=69003");
const sample = { total_results: 2, total_pages: 1, results: [
  { siren: "123456789", nom_complet: "BELLE PEAU SARL", etat_administratif: "A", tranche_effectif_salarie: "01", date_creation: new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10),
    dirigeants: [{ type_dirigeant: "personne physique", nom: "X" }], siege: { activite_principale: "96.02B", code_postal: "69003", libelle_commune: "LYON", adresse: "1 RUE A 69003 LYON", liste_enseignes: ["INSTITUT ÉCLAT"] } },
  { siren: "987654321", nom_complet: "GRANDE CHAINE SA", etat_administratif: "A", tranche_effectif_salarie: "42", date_creation: "1990-01-01", siege: { activite_principale: "96.02B", code_postal: "69100", libelle_commune: "VILLEURBANNE", adresse: "2 AV B" } }] };
let called = "";
const fake = async url => { called = url; return { ok: true, json: async () => sample }; };
const env = {};
const r = await prospectSearch(env, { id: 1 }, "pro", u, fake);
t("200", r.status === 200);
t("naf passé", called.includes("activite_principale=96.02B") && called.includes("code_postal=69003") && called.includes("etat_administratif=A"));
t("trié par score", r.body.results[0].siren === "123456789" && r.body.results[0].score > r.body.results[1].score);
t("score max", r.body.results[0].score === 100);
t("enseigne", r.body.results[0].enseigne === "INSTITUT ÉCLAT");
t("jamais de téléphone ni email", !JSON.stringify(r.body).match(/phone|email|telephone/i));
t("pas de nom de dirigeant", !JSON.stringify(r.body.results).includes('"X"'));
t("source + date", /Annuaire/.test(r.body.source) && /^\d{4}-\d{2}-\d{2}$/.test(r.body.at));
t("poids = 100", Object.values(SCORE_W).reduce((a, b) => a + b, 0) === 100);
t("essentiel refusé", (await prospectSearch(env, { id: 1 }, "essentiel", u, fake)).status === 402);
t("gratuit refusé", (await prospectSearch(env, { id: 1 }, "free", u, fake)).status === 402);
t("lieu invalide", (await prospectSearch(env, { id: 1 }, "pro", new URL("https://x/?m=beaute&where=Lyon"), fake)).status === 400);
t("métier inconnu", (await prospectSearch(env, { id: 1 }, "pro", new URL("https://x/?m=zz&where=69"), fake)).status === 400);
const rd = await prospectSearch(env, { id: 1 }, "pro", new URL("https://x/?m=beaute&where=69"), fake);
t("département", called.includes("departement=69") && rd.body.results[1].why.includes("même département"));
const down = await prospectSearch(env, { id: 1 }, "pro", u, async () => { throw new Error("x"); });
t("panne = 502", down.status === 502);
// quota
const store = new Map(), QUOTA = { idFromName: k => k, get: k => ({ peek: async d => store.get(k + d) || 0, add: async d => store.set(k + d, (store.get(k + d) || 0) + 1) }) };
let last; for (let i = 0; i < 21; i++) last = await prospectSearch({ QUOTA }, { id: 7 }, "pro", u, fake);
t("quota 20/jour", last.status === 429);
console.log(`${ok} réussis, ${ko} en échec`); if (ko) process.exit(1);
