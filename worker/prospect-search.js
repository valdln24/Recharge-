/* Recherche de prospects professionnels (rubrique Contacts › Trouver).
   Source unique : l'API publique « Recherche d'entreprises » de l'État (recherche-entreprises.api.gouv.fr),
   données ouvertes INSEE / RNE. Pas de scraping, pas de stockage : on renvoie la liste, l'appli garde
   seulement ce que la personne ajoute elle-même à ses prospects. Aucun téléphone ni email inventé :
   l'API n'en donne pas, l'appli propose donc de chercher le contact public de l'entreprise.
   Réservé au Pro / Équipe / offert ; 20 recherches par jour et par compte. */

const API = "https://recherche-entreprises.api.gouv.fr/search";
export const PER_DAY = 20;

/* Métiers proposés → codes d'activité (NAF rév. 2). Liste courte et vérifiable. */
export const METIERS = {
  coiffure: { label: "Salons de coiffure", naf: ["96.02A"] },
  beaute: { label: "Instituts de beauté, esthétique", naf: ["96.02B"] },
  bienetre: { label: "Bien-être, spa, massage", naf: ["96.04Z"] },
  sport: { label: "Salles de sport, fitness", naf: ["93.13Z", "93.12Z"] },
  pharmacie: { label: "Pharmacies", naf: ["47.73Z"] },
  parapharma: { label: "Parfumeries, cosmétiques", naf: ["47.75Z"] },
  bio: { label: "Magasins bio, alimentation", naf: ["47.29Z", "47.11B"] },
  sante: { label: "Kinés, praticiens paramédicaux", naf: ["86.90E", "86.90F"] },
  mode: { label: "Boutiques de vêtements", naf: ["47.71Z"] },
  coworking: { label: "Coworkings, bureaux partagés", naf: ["68.20B", "82.11Z"] },
  asso: { label: "Associations (sport, culture, loisirs)", naf: ["94.99Z"] },
  traiteur: { label: "Traiteurs, événementiel", naf: ["56.21Z", "82.30Z"] },
  menage: { label: "Entreprises de ménage, nettoyage", naf: ["81.21Z", "81.22Z"] },
  immo: { label: "Agences immobilières", naf: ["68.31Z"] },
  gites: { label: "Gîtes, locations de vacances", naf: ["55.20Z"] },
  creche: { label: "Crèches, garde d'enfants", naf: ["88.91A"] },
  pressing: { label: "Pressings, laveries", naf: ["96.01B"] },
  deco: { label: "Décoration, équipement de la maison", naf: ["47.59B"] },
  fleur: { label: "Fleuristes", naf: ["47.76Z"] }
};

/* Poids du score (total 100), expliqués à la personne dans l'appli. */
export const SCORE_W = { activite: 25, proximite: 20, actif: 20, taille: 15, recent: 10, contact: 10 };

const clean = (s, n = 80) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);

export function score(e, want) {
  const s = e.siege || {}, why = [];
  let pts = 0;
  const naf = s.activite_principale || e.activite_principale || "";
  if (want.naf.includes(naf)) { pts += SCORE_W.activite; why.push("activité recherchée"); }
  if (want.cp && s.code_postal === want.cp) { pts += SCORE_W.proximite; why.push("même code postal"); }
  else if (want.dep && String(s.code_postal || "").startsWith(want.dep)) { pts += Math.round(SCORE_W.proximite / 2); why.push("même département"); }
  if ((e.etat_administratif || s.etat_administratif) === "A") { pts += SCORE_W.actif; why.push("en activité"); }
  const tr = String(e.tranche_effectif_salarie || "");
  if (/^(01|02|03|11|12)$/.test(tr)) { pts += SCORE_W.taille; why.push("petite structure, décision rapide"); }
  else if (tr === "NN" || tr === "00" || !tr) { pts += Math.round(SCORE_W.taille / 2); }
  const created = e.date_creation || s.date_creation || "";
  if (created && Date.now() - Date.parse(created) < 3 * 365 * 864e5) { pts += SCORE_W.recent; why.push("créée il y a moins de 3 ans"); }
  if (e.dirigeants && e.dirigeants.some(d => d.type_dirigeant === "personne physique")) { pts += SCORE_W.contact; why.push("dirigeant identifiable"); }
  return { score: Math.min(100, pts), why };
}

export async function prospectSearch(env, user, plan, url, fetchImpl = fetch) {
  if (!plan || plan === "free" || plan === "essentiel") return { status: 402, body: { error: "La recherche de prospects est incluse dans le Pro." } };
  const metier = METIERS[url.searchParams.get("m")];
  if (!metier) return { status: 400, body: { error: "Choisissez une activité." } };
  const where = String(url.searchParams.get("where") || "").replace(/\s/g, "");
  const cp = /^\d{5}$/.test(where) ? where : "", dep = !cp && /^(\d{2}|2A|2B|97\d)$/i.test(where) ? where.toUpperCase() : "";
  if (!cp && !dep) return { status: 400, body: { error: "Indiquez un code postal (5 chiffres) ou un département (2 chiffres)." } };
  const page = Math.max(1, Math.min(5, parseInt(url.searchParams.get("p") || "1", 10) || 1));
  if (env.QUOTA) {
    const day = new Date().toISOString().slice(0, 10), q = env.QUOTA.get(env.QUOTA.idFromName("psearch:" + user.id));
    if (await q.peek(day) >= PER_DAY) return { status: 429, body: { error: `Vous avez fait vos ${PER_DAY} recherches du jour. À demain !` } };
    await q.add(day);
  }
  const qs = new URLSearchParams({ activite_principale: metier.naf.join(","), etat_administratif: "A", per_page: "20", page: String(page) });
  if (cp) qs.set("code_postal", cp); else qs.set("departement", dep);
  let data;
  try {
    const r = await fetchImpl(API + "?" + qs, { headers: { Accept: "application/json", "User-Agent": "Recharge (getrecharge.fr)" } });
    if (!r.ok) return { status: 502, body: { error: "La base publique des entreprises ne répond pas. Réessayez dans un moment." } };
    data = await r.json();
  } catch { return { status: 502, body: { error: "La base publique des entreprises ne répond pas. Réessayez dans un moment." } }; }
  const want = { naf: metier.naf, cp, dep };
  const results = (data.results || []).map(e => {
    const s = e.siege || {}, sc = score(e, want);
    return {
      siren: clean(e.siren, 9), name: clean(e.nom_raison_sociale && e.nom_complet !== e.nom_raison_sociale ? e.nom_complet : e.nom_complet || e.nom_raison_sociale),
      enseigne: clean((s.liste_enseignes || [])[0] || ""), address: clean(s.adresse || "", 140), cp: clean(s.code_postal, 5), city: clean(s.libelle_commune || ""),
      activity: metier.label, created: clean(e.date_creation || s.date_creation || "", 10), score: sc.score, why: sc.why
    };
  }).sort((a, b) => b.score - a.score);
  return { status: 200, body: { results, total: data.total_results || results.length, page, pages: Math.min(5, data.total_pages || 1), source: "Annuaire des entreprises (État, données INSEE/RNE)", at: new Date().toISOString().slice(0, 10), weights: SCORE_W } };
}
