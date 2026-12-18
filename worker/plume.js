// Recharge · boîte de réception Plume (généralisée en lecture/décision)
// Plume pousse des prospects qualifiés et des changements de statut ; rien n'écrit
// directement dans les données du téléphone (bloc backups). La vendeuse valide
// chaque élément dans l'appli avant fusion dans ses prospects locaux.
import { sameKey } from "./util.js";
import { validateProfile, getProfile, saveProfile, generateDrafts, usageToday, parisDay, dailyGenerationLimit, getPack, effectiveLimits, PACKS } from "./prospecting.js";

export const PLUME_TYPES = ["prospect", "status_update", "note"];

/* Clé Plume : secret Cloudflare PLUME_API_KEY, en-tête X-Plume-Key, temps constant.
   Sans secret configuré ou clé trop courte/fausse : refus (404 côté route). */
export function plumeKeyOk(env, request) {
  const key = request.headers.get("X-Plume-Key") || "";
  return !!env.PLUME_API_KEY && env.PLUME_API_KEY.length >= 16 && key.length >= 16 && sameKey(key, env.PLUME_API_KEY);
}

/* Périmètre verrouillé : un seul compte. PLUME_USER_EMAIL si défini, sinon le
   premier email de ADMIN_EMAILS. Aucun autre compte n'est accessible par la clé. */
export function plumeUserEmail(env) {
  const direct = String(env.PLUME_USER_EMAIL || "").trim().toLowerCase();
  if (direct) return direct;
  return String(env.ADMIN_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean)[0] || "";
}

export function validatePlumeItem(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Élément invalide.";
  if (!PLUME_TYPES.includes(body.type)) return "Type invalide (prospect, status_update ou note).";
  if (!body.payload || typeof body.payload !== "object" || Array.isArray(body.payload)) return "Payload invalide.";
  if (JSON.stringify(body.payload).length > 8000) return "Payload trop volumineux.";
  if (body.type === "prospect" && !String(body.payload.name || body.payload.handle || "").trim()) return "Prospect sans nom ni pseudo.";
  if (body.type === "status_update" && !String(body.payload.handle || body.payload.name || "").trim()) return "Statut sans prospect cible.";
  return null;
}

const cleanHandle = v => String(v || "").trim().replace(/^@/, "").toLowerCase().slice(0, 80);

async function scopedUser(env, HttpError) {
  const email = plumeUserEmail(env);
  if (!email) throw new HttpError(404, "Introuvable.");
  const user = await env.DB.prepare("SELECT id, email FROM users WHERE lower(email) = ?").bind(email).first();
  if (!user) throw new HttpError(404, "Introuvable.");
  return user;
}

export async function plumeRoute(p, m, request, env, url, { auth, json, HttpError, readJson }) {
  // Dépôt par Plume : clé seule, jamais de session Bearer
  if (p === "/api/plume/inbox" && m === "POST") {
    if (!plumeKeyOk(env, request)) throw new HttpError(404, "Introuvable.");
    const user = await scopedUser(env, HttpError);
    const body = await readJson(request, 32 * 1024);
    const err = validatePlumeItem(body);
    if (err) throw new HttpError(400, err);
    const handle = cleanHandle(body.payload.handle || body.payload.instagram);
    if (body.type === "prospect" && handle) {
      const dup = await env.DB.prepare(
        "SELECT id FROM plume_inbox WHERE user_id = ? AND type = 'prospect' AND status = 'pending' AND lower(json_extract(payload, '$.handle')) = ? LIMIT 1"
      ).bind(user.id, handle).first().catch(() => null);
      if (dup) return json({ ok: true, id: dup.id, duplicate: true });
    }
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO plume_inbox (id, user_id, type, payload, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)"
    ).bind(id, user.id, body.type, JSON.stringify(body.payload), Date.now()).run();
    return json({ ok: true, id }, 201);
  }
  // Lecture et décision : session normale. Chaque utilisatrice ne voit et ne
  // traite que les éléments rattachés à son propre user_id (isolation stricte
  // dans chaque requête SQL ci-dessous). Le dépôt par clé reste, lui, limité
  // au périmètre Valentin tant que les clés par utilisatrice n'existent pas.
  const user = await auth(request, env);
  // Questionnaire de prospection : chaque utilisatrice lit et écrit sa propre fiche.
  if (p === "/api/plume/profile" && m === "GET") {
    const profile = await getProfile(env.DB, user.id);
    const usage = await usageToday(env.DB, user.id, parisDay());
    const pack = await getPack(env.DB, user.id);
    const limits = effectiveLimits(user.plan, pack && pack.pack);
    return json({ ok: true, profile, usage, limit: limits.generations, limits, pack, plan: user.plan || null,
      packs: Object.entries(PACKS).map(([key, v]) => ({ key, label: v.label, profiles: v.profiles, generations: v.generations })) });
  }
  if (p === "/api/plume/profile" && (m === "PUT" || m === "POST")) {
    const body = await readJson(request, 16 * 1024);
    const { profile, error } = validateProfile(body);
    if (error) throw new HttpError(400, error);
    const pack = await getPack(env.DB, user.id);
    const limits = effectiveLimits(user.plan, pack && pack.pack);
    if (profile.dailyCount > Math.max(limits.profiles, 10))
      throw new HttpError(402, "Le rythme de 20 profils par jour est réservé au Pack Prospection + et au Pack Leader.");
    return json({ ok: true, profile: await saveProfile(env.DB, user.id, profile) });
  }
  // Moteur : dépose les brouillons du jour dans la boîte de l'utilisatrice.
  // Elle vient de s'authentifier, donc elle est active ; plafond et fiche
  // complète sont vérifiés dans generateDrafts avant toute génération payante.
  if (p === "/api/plume/generate" && m === "POST") {
    try {
      return json(await generateDrafts({ env, db: env.DB, user, activeNow: true }), 201);
    } catch (e) {
      throw new HttpError(e.status || 502, e.message || "Le moteur ne répond pas pour le moment.");
    }
  }
  if (p === "/api/plume/inbox" && m === "GET") {
    const status = ["pending", "applied", "dismissed"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "pending";
    const rows = await env.DB.prepare(
      "SELECT id, type, payload, status, created_at, applied_at FROM plume_inbox WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 100"
    ).bind(user.id, status).all();
    const items = (rows.results || []).map(r => ({ id: r.id, type: r.type, payload: JSON.parse(r.payload || "{}"), status: r.status, createdAt: r.created_at, appliedAt: r.applied_at }));
    return json({ ok: true, items });
  }
  const match = p.match(/^\/api\/plume\/inbox\/([A-Za-z0-9-]{8,64})\/(apply|dismiss)$/);
  if (match && m === "POST") {
    const next = match[2] === "apply" ? "applied" : "dismissed";
    const res = await env.DB.prepare(
      "UPDATE plume_inbox SET status = ?, applied_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'"
    ).bind(next, Date.now(), match[1], user.id).run();
    if (!res.meta || !res.meta.changes) throw new HttpError(404, "Élément introuvable ou déjà traité.");
    return json({ ok: true, id: match[1], status: next });
  }
  throw new HttpError(404, "Introuvable.");
}
