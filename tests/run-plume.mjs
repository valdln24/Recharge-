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
