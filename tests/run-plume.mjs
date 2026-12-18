// Boîte de réception Plume : clé, périmètre, validation (worker/plume.js)
import { plumeKeyOk, plumeUserEmail, validatePlumeItem } from "../worker/plume.js";
let ok = 0, ko = 0; const t = (n, c) => { if (c) ok++; else { ko++; console.log("ÉCHEC", n); } };
const req = key => ({ headers: { get: h => h === "X-Plume-Key" ? key : null } });
const env = { PLUME_API_KEY: "cle-de-test-assez-longue", ADMIN_EMAILS: "valentin@exemple.fr, autre@exemple.fr" };
t("bonne clé acceptée", plumeKeyOk(env, req("cle-de-test-assez-longue")));
t("mauvaise clé refusée", !plumeKeyOk(env, req("cle-de-test-assez-longuf")));
t("clé absente refusée", !plumeKeyOk(env, req("")));
t("sans secret configuré refusé", !plumeKeyOk({}, req("cle-de-test-assez-longue")));
t("périmètre = premier admin", plumeUserEmail(env) === "valentin@exemple.fr");
t("périmètre dédié prioritaire", plumeUserEmail({ ...env, PLUME_USER_EMAIL: "Moi@Exemple.fr" }) === "moi@exemple.fr");
t("prospect valide", validatePlumeItem({ type: "prospect", payload: { name: "Marion", handle: "marion.mood" } }) === null);
t("type invalide", !!validatePlumeItem({ type: "spam", payload: {} }));
t("prospect sans identité", !!validatePlumeItem({ type: "prospect", payload: {} }));
t("statut sans cible", !!validatePlumeItem({ type: "status_update", payload: { heat: "chaud" } }));
console.log(`${ok} réussis, ${ko} en échec`); if (ko) process.exit(1);

// --- Isolation par utilisatrice (lecture / apply / dismiss) ---
import { plumeRoute } from "../worker/plume.js";
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const rows = [
  { id: "item-aaaa", user_id: "user-a", type: "prospect", payload: JSON.stringify({ name: "A" }), status: "pending", created_at: 2, applied_at: null },
  { id: "item-bbbb", user_id: "user-b", type: "prospect", payload: JSON.stringify({ name: "B" }), status: "pending", created_at: 1, applied_at: null },
];
const fakeDb = { prepare(sql) { return { bind(...args) { return {
  async first() { return null; },
  async all() { const [uid, status] = args; return { results: rows.filter(r => r.user_id === uid && r.status === status) }; },
  async run() { const [next, at, id, uid] = args; const r = rows.find(x => x.id === id && x.user_id === uid && x.status === "pending");
    if (!r) return { meta: { changes: 0 } }; r.status = next; r.applied_at = at; return { meta: { changes: 1 } }; },
}; } }; } };
const helpers = user => ({
  auth: async () => user,
  json: (data, status = 200) => ({ status, data }),
  HttpError,
  readJson: async () => ({}),
});
const envDb = { DB: fakeDb };
const url = new URL("https://getrecharge.fr/api/plume/inbox");
const listA = await plumeRoute("/api/plume/inbox", "GET", {}, envDb, url, helpers({ id: "user-a" }));
t("A ne voit que ses éléments", listA.data.items.length === 1 && listA.data.items[0].id === "item-aaaa");
const listB = await plumeRoute("/api/plume/inbox", "GET", {}, envDb, url, helpers({ id: "user-b" }));
t("B ne voit que ses éléments", listB.data.items.length === 1 && listB.data.items[0].id === "item-bbbb");
let refused = false;
try { await plumeRoute("/api/plume/inbox/item-aaaa/apply", "POST", {}, envDb, url, helpers({ id: "user-b" })); }
catch (e) { refused = e.status === 404; }
t("B ne peut pas appliquer l'élément de A", refused && rows[0].status === "pending");
const applied = await plumeRoute("/api/plume/inbox/item-aaaa/apply", "POST", {}, envDb, url, helpers({ id: "user-a" }));
t("A applique son propre élément", applied.data.status === "applied" && rows[0].status === "applied");
const dismissed = await plumeRoute("/api/plume/inbox/item-bbbb/dismiss", "POST", {}, envDb, url, helpers({ id: "user-b" }));
t("B écarte son propre élément", dismissed.data.status === "dismissed" && rows[1].status === "dismissed");
console.log(`${ok} réussis au total, ${ko} en échec`); if (ko) process.exit(1);
