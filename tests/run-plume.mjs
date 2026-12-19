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

// --- Questionnaire de prospection + moteur (worker/prospecting.js) ---
import { validateProfile, profileComplete, dailyGenerationLimit, generateDrafts, saveProfile, getProfile } from "../worker/prospecting.js";
const fiche = { brand: "Farmasi", products: "soins rachetés tous les 2 mois", zone: "Dijon", target: "les_deux", addressForm: "vous", style: "Bonsoir, observation précise, question ouverte", dailyCount: 3, active: true };
t("fiche valide", !validateProfile(fiche).error && profileComplete(fiche));
t("fiche sans marque refusée", !!validateProfile({ ...fiche, brand: "" }).error);
t("rythme 10 inclus accepté dans la fiche", !validateProfile({ ...fiche, dailyCount: 10 }).error);
t("rythme 20 accepté dans la fiche (pack vérifié ensuite)", !validateProfile({ ...fiche, dailyCount: 20 }).error);
t("rythme au-delà du plafond de sécurité 20 refusé", !!validateProfile({ ...fiche, dailyCount: 30 }).error);
t("cible invalide refusée", !!validateProfile({ ...fiche, target: "tout-le-monde" }).error);
t("Essentiel sans IA = plafond 0", dailyGenerationLimit("essentiel") === 0 && dailyGenerationLimit("free") === 0);
t("Pro et Équipe = plafond 20", dailyGenerationLimit("pro") === 20 && dailyGenerationLimit("equipe") === 20);

function fakeProspectDb() {
  const profiles = new Map(), usage = new Map(), inbox = [], seen = new Map(), packs = new Map();
  return { profiles, usage, inbox, seen, packs, prepare(sql) { return { bind(...a) { return {
    async first() {
      if (sql.includes("FROM prospecting_profiles")) return profiles.get(a[0]) || null;
      if (sql.includes("FROM plume_packs")) return packs.get(a[0]) || null;
      if (sql.includes("FROM plume_generation_usage")) return usage.get(a[0] + "|" + a[1]) || null;
      if (sql.includes("FROM users")) return seen.has(a[0]) ? { last_seen_at: seen.get(a[0]) } : null;
      return null;
    },
    async all() { return { results: [] }; },
    async run() {
      if (sql.includes("INSERT INTO prospecting_profiles")) {
        profiles.set(a[0], { user_id: a[0], brand: a[1], products: a[2], zone: a[3], target: a[4], address_form: a[5], style: a[6], daily_count: a[7], active: a[8], created_at: a[9], updated_at: a[10] });
      } else if (sql.includes("INSERT INTO plume_generation_usage")) {
        const k = a[0] + "|" + a[1], u = usage.get(k) || { generations: 0, items: 0, input_tokens: 0, output_tokens: 0, cost_u: 0 };
        u.generations += a[2]; u.items += a[3]; usage.set(k, u);
      } else if (sql.includes("generations = MAX")) {
        const u = usage.get(a[2] + "|" + a[3]); if (u) { u.generations = Math.max(0, u.generations - a[0]); u.items = Math.max(0, u.items - a[1]); }
      } else if (sql.includes("input_tokens = input_tokens")) {
        const u = usage.get(a[3] + "|" + a[4]); if (u) { u.input_tokens += a[0]; u.output_tokens += a[1]; u.cost_u += a[2]; }
      } else if (sql.includes("INSERT INTO plume_packs")) {
        packs.set(a[0], { user_id: a[0], pack: a[1], status: "active", source: a[2], starts_at: a[3], ends_at: a[4], granted_by: a[5], updated_at: a[6] });
      } else if (sql.includes("DELETE FROM plume_packs")) {
        packs.delete(a[0]);
      } else if (sql.includes("INSERT INTO plume_inbox")) {
        inbox.push({ id: a[0], user_id: a[1], payload: a[2], created_at: a[3] });
      }
      return { meta: { changes: 1 } };
    },
  }; } }; } };
}
const fakeAi = async (profile, count) => ({
  items: Array.from({ length: count }, (_, i) => ({ angle: "Angle " + i + " " + profile.zone, message: "Bonsoir [prénom], [détail vrai] ?" })),
  inputTokens: 100, outputTokens: 50,
});
const dbP = fakeProspectDb();
await saveProfile(dbP, "user-a", fiche);
t("fiche relue pour A", (await getProfile(dbP, "user-a")).brand === "Farmasi");
t("isolation : B n'a pas la fiche de A", (await getProfile(dbP, "user-b")) === null);
let err = null;
try { await generateDrafts({ env: {}, db: dbP, user: { id: "user-b", plan: "pro" }, ai: fakeAi, activeNow: true }); } catch (e) { err = e; }
t("fiche incomplète = aucune génération", err && err.status === 400 && dbP.inbox.length === 0);
err = null;
try { await generateDrafts({ env: {}, db: dbP, user: { id: "user-a", plan: "essentiel" }, ai: fakeAi, activeNow: true }); } catch (e) { err = e; }
t("Essentiel = aucune génération IA", err && err.status === 402 && dbP.inbox.length === 0);
dbP.seen.set("user-a", Date.now() - 30 * 864e5);
err = null;
try { await generateDrafts({ env: {}, db: dbP, user: { id: "user-a", plan: "pro" }, ai: fakeAi }); } catch (e) { err = e; }
t("compte inactif = aucune génération", err && err.status === 400 && dbP.inbox.length === 0);
const gen = await generateDrafts({ env: {}, db: dbP, user: { id: "user-a", plan: "pro" }, ai: fakeAi, activeNow: true });
t("moteur dépose le rythme du jour", gen.created === 3 && dbP.inbox.length === 3 && dbP.inbox.every(x => x.user_id === "user-a"));
t("brouillons étiquetés sans profil inventé", dbP.inbox.every(x => { const p = JSON.parse(x.payload); return p.draft === true && !p.handle; }));
t("compteur générations et coût estimé", gen.usage.generations === 3 && gen.usage.cost_u > 0);
err = null;
try { await generateDrafts({ env: {}, db: dbP, user: { id: "user-a", plan: "pro" }, ai: fakeAi, activeNow: true }); } catch (e) { err = e; }
t("rythme quotidien respecté", err && err.status === 429 && dbP.inbox.length === 3);
// Plafond dur : usage déjà à 19 générations, fiche à 5/jour -> 1 seul brouillon, puis refus.
const dbCap = fakeProspectDb();
await saveProfile(dbCap, "user-c", { ...fiche, dailyCount: 5 });
const dayKey = "user-c|" + (await import("../worker/prospecting.js")).parisDay();
dbCap.usage.set(dayKey, { generations: 19, items: 0, input_tokens: 0, output_tokens: 0, cost_u: 0 });
const genCap = await generateDrafts({ env: {}, db: dbCap, user: { id: "user-c", plan: "equipe" }, ai: fakeAi, activeNow: true });
t("plafond dur 20 jamais dépassé", genCap.created === 1 && genCap.usage.generations === 20);
console.log(`${ok} réussis au total, ${ko} en échec`); if (ko) process.exit(1);

// --- Packs de profils supplémentaires ---
import { effectiveLimits, setPack, getPack, ABSOLUTE_MAX_PROFILES_PER_DAY } from "../worker/prospecting.js";
t("inclus Pro : 10 profils / 20 générations", effectiveLimits("pro", null).profiles === 10 && effectiveLimits("pro", null).generations === 20);
t("Pack Prospection + : +10 profils, générations doublées (20/40)", effectiveLimits("pro", "prospection_plus").profiles === 20 && effectiveLimits("pro", "prospection_plus").generations === 40);
t("Pack Leader Équipe : 20 profils / 40 générations par membre", effectiveLimits("equipe", "leader").profiles === 20 && effectiveLimits("equipe", "leader").generations === 40);
t("Essentiel reste à 0 même avec un pack", effectiveLimits("essentiel", "prospection_plus").generations === 0 && effectiveLimits("essentiel", "prospection_plus").profiles === 0);
t("plafond de sécurité 20 profils/jour", ABSOLUTE_MAX_PROFILES_PER_DAY === 20 && effectiveLimits("pro", "prospection_plus").profiles <= 20);
const dbPack = fakeProspectDb();
await saveProfile(dbPack, "user-p", { ...fiche, dailyCount: 20 });
const sansPack = await generateDrafts({ env: {}, db: dbPack, user: { id: "user-p", plan: "pro" }, ai: fakeAi, activeNow: true });
t("sans pack, rythme 20 ramené aux 10 inclus", sansPack.created === 10 && sansPack.limit === 20);
await setPack(dbPack, "user-p", "prospection_plus", { grantedBy: "admin@exemple.fr" });
t("pack lu pour son compte", (await getPack(dbPack, "user-p")).pack === "prospection_plus");
t("isolation : autre compte sans pack", (await getPack(dbPack, "user-q")) === null);
const avecPack = await generateDrafts({ env: {}, db: dbPack, user: { id: "user-p", plan: "pro" }, ai: fakeAi, activeNow: true });
t("avec pack, +10 profils et générations doublées", avecPack.created === 10 && avecPack.usage.items === 20 && avecPack.limit === 40);
err = null;
try { await generateDrafts({ env: {}, db: dbPack, user: { id: "user-p", plan: "pro" }, ai: fakeAi, activeNow: true }); } catch (e) { err = e; }
t("plafond de sécurité 20 jamais dépassé", err && err.status === 429 && dbPack.inbox.length === 20);
await setPack(dbPack, "user-p", "leader", { endsAt: Date.now() - 1000 });
t("pack expiré ignoré", (await getPack(dbPack, "user-p")) === null);
await setPack(dbPack, "user-p", null);
t("pack retiré", (await getPack(dbPack, "user-p")) === null);
console.log(`${ok} réussis au total, ${ko} en échec`); if (ko) process.exit(1);
