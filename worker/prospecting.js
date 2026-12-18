// Recharge · questionnaire de prospection + moteur « Préparé pour toi »
// Chaque utilisatrice décrit sa prospection (marque, produits à rachat, zone,
// cible, ton, rythme). Le moteur dépose ensuite des brouillons d'angle et de
// message dans SA boîte plume_inbox, qu'elle valide un par un.
// Sources de profils : aucune source de profils réels n'est encore branchée.
// Le moteur ne doit donc inventer aucune personne : il produit des brouillons
// clairement étiquetés à partir des critères, avec des emplacements
// [prénom] / [détail vrai] à compléter quand une source licite fournira de
// vrais profils (point d'extension : fournir `candidates` à generateDrafts,
// chaque candidat venant d'une source licite avec sa provenance).
// Aucun scraping Instagram, aucun envoi automatique.

export const TARGETS = ["clientes", "partenaires", "les_deux"];
export const ADDRESS_FORMS = ["vous", "tu"];
export const DAILY_COUNTS = [3, 5, 10, 20];
/* Plafonds de docs/PLUME_IA_LIMITES.md : Essentiel sans IA = 0,
   Pro / Équipe = 20 générations et 10 profils préparés par jour et par personne.
   Les anciens plans payants (recharge, fondatrice, offert) suivent le Pro. */
export const AI_PLANS = ["pro", "equipe", "recharge", "fondatrice", "offert"];
export function dailyGenerationLimit(plan) {
  return AI_PLANS.includes(String(plan || "").toLowerCase()) ? 20 : 0;
}
/* Packs de profils supplémentaires (droit d'accès par compte, table plume_packs).
   Modèle décidé par Valentin : inclus Pro/Équipe = 10 profils personnalisés
   et 20 générations par jour et par personne. Pack supplémentaire = +10
   profils et générations doublées (20 profils, 40 générations) pour environ
   4 €/mois, 100 % Recharge, aucun partage leader sur les packs.
   Plafond de sécurité absolu : 20 profils/jour. Au-delà, le risque de
   limitation du compte Instagram devient réel ; et même à 20, le rythme
   humain reste la règle : préparer 20 profils ne veut pas dire envoyer
   20 messages froids le même jour. L'argument reste la qualité.
   Essentiel reste à 0, pack ou non : les packs supposent un plan avec IA. */
export const PACKS = {
  prospection_plus: { label: "Pack Prospection +", profiles: 20, generations: 40 },
  leader: { label: "Pack Leader", profiles: 20, generations: 40 },
};
export const ABSOLUTE_MAX_PROFILES_PER_DAY = 20;
export const MAX_PROFILES_PER_DAY = 10;
export function effectiveLimits(plan, pack) {
  const base = dailyGenerationLimit(plan);
  if (!base) return { generations: 0, profiles: 0, pack: null };
  const p = PACKS[String(pack || "").toLowerCase()];
  if (!p) return { generations: base, profiles: MAX_PROFILES_PER_DAY, pack: null };
  return { generations: p.generations, profiles: Math.min(p.profiles, ABSOLUTE_MAX_PROFILES_PER_DAY), pack: String(pack).toLowerCase() };
}
export async function getPack(db, userId, now = Date.now()) {
  const row = await db.prepare("SELECT pack, status, source, starts_at, ends_at FROM plume_packs WHERE user_id = ?")
    .bind(userId).first().catch(() => null);
  if (!row || row.status !== "active" || !PACKS[row.pack]) return null;
  if (row.starts_at && row.starts_at > now) return null;
  if (row.ends_at && row.ends_at <= now) return null;
  return { pack: row.pack, label: PACKS[row.pack].label, source: row.source, startsAt: row.starts_at, endsAt: row.ends_at };
}
export async function setPack(db, userId, pack, { source = "admin", grantedBy = null, endsAt = null, now = Date.now() } = {}) {
  if (!pack) {
    await db.prepare("DELETE FROM plume_packs WHERE user_id = ?").bind(userId).run();
    return null;
  }
  if (!PACKS[pack]) { const e = new Error("Pack inconnu."); e.status = 400; throw e; }
  await db.prepare(
    `INSERT INTO plume_packs (user_id, pack, status, source, starts_at, ends_at, granted_by, updated_at)
     VALUES (?, ?, 'active', ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET pack = excluded.pack, status = 'active', source = excluded.source,
       starts_at = excluded.starts_at, ends_at = excluded.ends_at, granted_by = excluded.granted_by, updated_at = excluded.updated_at`
  ).bind(userId, pack, source, now, endsAt, grantedBy, now).run();
  return getPack(db, userId, now);
}
const INACTIVE_MS = 14 * 864e5;
/* Prix publics Anthropic relevés dans worker/coach.js (modèle léger),
   dollars par million de jetons, pour le coût estimé par compte. */
const PRICE_LIGHT = { in: 2, out: 10 };
export const estimateCostU = (inputTokens, outputTokens) =>
  Math.round(((inputTokens || 0) * PRICE_LIGHT.in + (outputTokens || 0) * PRICE_LIGHT.out));

const clean = (v, max) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

export function validateProfile(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Fiche invalide." };
  const profile = {
    brand: clean(body.brand, 80),
    products: clean(body.products, 200),
    zone: clean(body.zone, 100),
    target: clean(body.target, 20),
    addressForm: clean(body.addressForm ?? body.address_form, 10),
    style: clean(body.style, 500),
    dailyCount: Number(body.dailyCount ?? body.daily_count),
    active: body.active === undefined ? true : !!body.active,
  };
  if (profile.brand.length < 2) return { error: "Indiquez votre marque." };
  if (profile.products.length < 2) return { error: "Indiquez vos produits à rachat (ceux que vos clientes rachètent régulièrement)." };
  if (profile.zone.length < 2) return { error: "Indiquez votre zone de prospection." };
  if (!TARGETS.includes(profile.target)) return { error: "Choisissez qui vous cherchez : clientes, partenaires, ou les deux." };
  if (!ADDRESS_FORMS.includes(profile.addressForm)) return { error: "Choisissez le vouvoiement ou le tutoiement." };
  if (profile.style.length < 3) return { error: "Décrivez votre style de message en quelques mots." };
  if (!DAILY_COUNTS.includes(profile.dailyCount)) return { error: "Choisissez un rythme de 3, 5, 10 ou 20 profils par jour (20 avec un pack)." };
  return { profile };
}

export const profileComplete = p => !!p && !validateProfile(p).error;

export const parisDay = (now = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));

const rowToProfile = r => r ? {
  brand: r.brand, products: r.products, zone: r.zone, target: r.target,
  addressForm: r.address_form, style: r.style, dailyCount: r.daily_count,
  active: !!r.active, updatedAt: r.updated_at,
} : null;

export async function getProfile(db, userId) {
  const row = await db.prepare("SELECT * FROM prospecting_profiles WHERE user_id = ?").bind(userId).first();
  return rowToProfile(row);
}

export async function saveProfile(db, userId, profile, now = Date.now()) {
  await db.prepare(
    `INSERT INTO prospecting_profiles (user_id, brand, products, zone, target, address_form, style, daily_count, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET brand = excluded.brand, products = excluded.products, zone = excluded.zone,
       target = excluded.target, address_form = excluded.address_form, style = excluded.style,
       daily_count = excluded.daily_count, active = excluded.active, updated_at = excluded.updated_at`
  ).bind(userId, profile.brand, profile.products, profile.zone, profile.target, profile.addressForm,
    profile.style, profile.dailyCount, profile.active ? 1 : 0, now, now).run();
  return getProfile(db, userId);
}

export async function usageToday(db, userId, day) {
  const row = await db.prepare(
    "SELECT generations, items, input_tokens, output_tokens, cost_u FROM plume_generation_usage WHERE user_id = ? AND day = ?"
  ).bind(userId, day).first();
  return row || { generations: 0, items: 0, input_tokens: 0, output_tokens: 0, cost_u: 0 };
}

async function reserve(db, userId, day, count) {
  await db.prepare(
    `INSERT INTO plume_generation_usage (user_id, day, generations, items) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, day) DO UPDATE SET generations = generations + excluded.generations, items = items + excluded.items`
  ).bind(userId, day, count, count).run();
}
async function release(db, userId, day, count) {
  await db.prepare(
    "UPDATE plume_generation_usage SET generations = MAX(0, generations - ?), items = MAX(0, items - ?) WHERE user_id = ? AND day = ?"
  ).bind(count, count, userId, day).run();
}

function buildPrompt(profile, count, candidates) {
  const cible = { clientes: "de futures clientes", partenaires: "de futures partenaires d'activité", les_deux: "de futures clientes et partenaires" }[profile.target];
  const ton = profile.addressForm === "vous" ? "vouvoiement" : "tutoiement";
  const source = candidates && candidates.length
    ? `Profils fournis par une source licite (n'utilise que ceux-ci, tels quels) : ${JSON.stringify(candidates)}`
    : "Aucun profil réel n'est fourni : n'invente aucune personne, aucun pseudo, aucun détail personnel. Écris des brouillons avec les emplacements [prénom] et [détail vrai de son contenu] à compléter.";
  return `Tu prépares la prospection d'une vendeuse en vente directe.
Marque : ${profile.brand}. Produits à rachat : ${profile.products}. Zone : ${profile.zone}.
Elle cherche ${cible}. Ton : ${ton}. Son style : ${profile.style}.
${source}
Prépare ${count} brouillon(s) différent(s). Chaque brouillon : un angle d'approche précis et honnête, et un premier message court qui lui ressemble, sans pitch produit ni opportunité dans le premier message, avec une seule question ouverte facile. Jamais de compliment sur le physique ou les photos personnelles.
Réponds uniquement en JSON : [{"angle":"...","message":"..."}]`;
}

async function anthropicDrafts(env, profile, count, candidates) {
  if (!env.ANTHROPIC_API_KEY) { const e = new Error("Le moteur IA n'est pas encore activé."); e.status = 503; throw e; }
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const res = await client.messages.create({
    model: "claude-sonnet-5-5", max_tokens: 2000,
    messages: [{ role: "user", content: buildPrompt(profile, count, candidates) }],
  });
  const text = (res.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
  const match = text.match(/\[[\s\S]*\]/);
  let items = [];
  try { items = JSON.parse(match ? match[0] : "[]"); } catch { items = []; }
  return {
    items: (Array.isArray(items) ? items : []).slice(0, count)
      .map(x => ({ angle: clean(x && x.angle, 500), message: clean(x && x.message, 1200) }))
      .filter(x => x.angle && x.message),
    inputTokens: (res.usage && res.usage.input_tokens) || 0,
    outputTokens: (res.usage && res.usage.output_tokens) || 0,
  };
}

/* Génère les brouillons du jour dans la boîte de l'utilisatrice.
   Garde-fous, dans l'ordre : fiche complète et active, plan avec IA,
   activité récente, rythme quotidien, plafond dur de générations.
   `ai` et `candidates` sont injectables pour les tests et les futures sources. */
export async function generateDrafts({ env, db, user, now = Date.now(), ai = null, candidates = null, activeNow = false }) {
  const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
  const profile = await getProfile(db, user.id);
  if (!profileComplete(profile)) fail(400, "Complétez d'abord votre fiche de prospection.");
  if (!profile.active) fail(400, "Votre prospection est en pause. Réactivez-la dans votre fiche.");
  const pack = await getPack(db, user.id, now);
  const limits = effectiveLimits(user.plan, pack && pack.pack);
  const limit = limits.generations;
  if (!limit) fail(402, "La prospection préparée par IA est incluse dans le Pro et l'Équipe.");
  if (!activeNow) {
    const row = await db.prepare("SELECT last_seen_at FROM users WHERE id = ?").bind(user.id).first().catch(() => null);
    if (!row || !row.last_seen_at || now - row.last_seen_at > INACTIVE_MS) fail(400, "Aucune génération pour un compte inactif.");
  }
  const day = parisDay(now);
  const usage = await usageToday(db, user.id, day);
  const remainingProfiles = Math.min(profile.dailyCount, limits.profiles, ABSOLUTE_MAX_PROFILES_PER_DAY) - usage.items;
  if (remainingProfiles <= 0) fail(429, "Vos brouillons du jour sont déjà préparés. Revenez demain.");
  const count = Math.min(remainingProfiles, limit - usage.generations);
  if (count <= 0) fail(429, "Plafond de générations du jour atteint. Reprise demain.");
  await reserve(db, user.id, day, count);
  const after = await usageToday(db, user.id, day);
  if (after.generations > limit) { await release(db, user.id, day, count); fail(429, "Plafond de générations du jour atteint. Reprise demain."); }
  let out;
  try {
    out = ai ? await ai(profile, count, candidates) : await anthropicDrafts(env, profile, count, candidates);
  } catch (e) {
    await release(db, user.id, day, count);
    if (!e.status) e.status = 502;
    throw e;
  }
  const drafts = (out.items || []).slice(0, count);
  if (!drafts.length) { await release(db, user.id, day, count); fail(502, "Le moteur n'a rien préparé de valable. Réessayez dans un instant."); }
  if (drafts.length < count) await release(db, user.id, day, count - drafts.length);
  const ids = [];
  for (const d of drafts) {
    const id = crypto.randomUUID();
    const payload = {
      draft: true, source: candidates && candidates.length ? "source_licite" : "brouillon_criteres",
      name: "Brouillon à qualifier", angle: d.angle, message: d.message,
      note: "Brouillon préparé à partir de vos critères, sans profil réel : complétez [prénom] et [détail vrai] avant tout envoi.",
      brand: profile.brand, zone: profile.zone, target: profile.target,
    };
    await db.prepare(
      "INSERT INTO plume_inbox (id, user_id, type, payload, status, created_at) VALUES (?, ?, 'note', ?, 'pending', ?)"
    ).bind(id, user.id, JSON.stringify(payload), now).run();
    ids.push(id);
  }
  const inputTokens = out.inputTokens || 0, outputTokens = out.outputTokens || 0;
  await db.prepare(
    "UPDATE plume_generation_usage SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, cost_u = cost_u + ? WHERE user_id = ? AND day = ?"
  ).bind(inputTokens, outputTokens, estimateCostU(inputTokens, outputTokens), user.id, day).run();
  return { ok: true, created: ids.length, ids, day, usage: await usageToday(db, user.id, day), limit, limits, pack };
}
