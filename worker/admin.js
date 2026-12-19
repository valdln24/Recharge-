// Recharge · back-office (GET/POST /api/admin/...)
// Réservé aux adresses listées dans ADMIN_EMAILS (variable Cloudflare, séparées par des virgules).
// On se connecte comme dans l'appli (email + code) ; toute autre personne reçoit « Introuvable ».
// Chaque action qui change quelque chose exige une confirmation explicite et est notée dans admin_log.
// Aucun secret ici.

import { ibanDecrypt, MIN_PAYOUT, RATE } from "./gains.js";
import { coachSettings } from "./coach.js";
import { PRICING } from "./billing.js";
import { setPack, getPack, PACKS } from "./prospecting.js";

const DAY = 864e5;

export function isAdmin(env, email) {
  const list = String(env.ADMIN_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  return !!email && list.includes(String(email).toLowerCase());
}

export async function adminRoute(p, m, request, env, url, h) {
  const { auth, json, HttpError, readJson } = h;
  const u = await auth(request, env);
  if (!isAdmin(env, u.email)) throw new HttpError(404, "Introuvable.");
  const now = Date.now();
  const log = (action, target, detail) => env.DB.prepare("INSERT INTO admin_log (at, admin, action, target, detail) VALUES (?, ?, ?, ?, ?)")
    .bind(Date.now(), u.email, action, target || null, detail ? String(detail).slice(0, 300) : null).run();
  const body = m === "POST" ? await readJson(request) : {};
  const email = String(body.email || "").trim().toLowerCase();
  const target = async () => {
    if (!email || email.length > 254) throw new HttpError(400, "Email manquant.");
    return await env.DB.prepare("SELECT id, email, plan, stripe_customer, stripe_sub, gift_until FROM users WHERE email = ?").bind(email).first();
  };
  const needConfirm = () => { if (body.confirm !== true) throw new HttpError(400, "Confirmation manquante."); };

  if (p === "/api/admin/me" && m === "GET") return json({ ok: true, email: u.email });

  /* Coach IA : consommation du mois par personne (estimation en dollars, comme la facture Anthropic) et réglages des limites */
  if (p === "/api/admin/coach-usage" && m === "GET") {
    const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : new Date().toISOString().slice(0, 7);
    const rows = ((await env.DB.prepare("SELECT c.user_id, u.email, u.plan, c.questions, c.searches, c.captures, c.eco, c.cost_u FROM coach_usage c LEFT JOIN users u ON u.id = c.user_id WHERE c.month = ? ORDER BY c.cost_u DESC LIMIT 300").bind(month).all()).results || []);
    const months = ((await env.DB.prepare("SELECT month, SUM(cost_u) AS cost_u, SUM(questions) AS questions, COUNT(*) AS people FROM coach_usage GROUP BY month ORDER BY month DESC LIMIT 6").all()).results || []);
    const payers = ((await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE plan IN ('pro','equipe','fondatrice','recharge','starter','offert')").first()) || {}).n || 0;
    return json({ month, rows, months, payers, settings: await coachSettings(env) });
  }
  /* Ventes (16/12) : jours offerts à l'inscription et offre de bienvenue */
  if (p === "/api/admin/sale-settings" && m === "GET") {
    const out = { trial_days: PRICING.trialDays || 0, exit_on: PRICING.exitOffer && PRICING.exitOffer.enabled !== false ? 1 : 0, coach_trial: (await coachSettings(env)).coach_trial };
    try { for (const r of ((await env.DB.prepare("SELECT k, v FROM app_settings WHERE k IN ('trial_days','exit_on')").all()).results || [])) out[r.k] = Math.max(0, Math.round(+r.v || 0)); } catch { /* défauts */ }
    const X = PRICING.exitOffer;
    return json({ ...out, exit: X ? { month: X.month, normal: PRICING.tiers.pro.month, minutes: X.minutes || 30, everyDays: X.everyDays || 7, months: X.months || 12 } : null });
  }
  if (p === "/api/admin/sale-settings" && m === "POST") {
    needConfirm();
    const trial = Math.max(0, Math.min(60, Math.round(+body.trial || 0))), exit = body.exit ? 1 : 0, ct = Math.max(0, Math.min(500, Math.round(+body.coachTrial || 0)));
    for (const [k, x] of [["trial_days", trial], ["exit_on", exit], ["coach_trial", ct]])
      await env.DB.prepare("INSERT INTO app_settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, String(x)).run();
    await log("ventes_reglages", null, `jours offerts ${trial}, Pépite ${ct} questions/jour pendant l'essai, offre de bienvenue ${exit ? "oui" : "non"}`);
    return json({ ok: true });
  }
  if (p === "/api/admin/coach-settings" && m === "POST") {
    needConfirm();
    const v = k => Math.max(0, Math.min(100000, Math.round(+body[k] || 0)));
    const soft = v("soft"), hard = v("hard"), alert = v("alert");
    for (const [k, x] of [["coach_soft", soft], ["coach_hard", hard], ["coach_alert", alert]])
      await env.DB.prepare("INSERT INTO app_settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, String(x)).run();
    await log("coach_limites", null, `économe dès ${soft}, pause à ${hard}, alerte ${alert} $`);
    return json({ ok: true });
  }

  if (p === "/api/admin/overview" && m === "GET") {
    const one = async (sql, ...b) => ((await env.DB.prepare(sql).bind(...b).first()) || {}).n || 0;
    const plans = (await env.DB.prepare("SELECT plan, COUNT(*) AS n FROM users GROUP BY plan").all()).results || [];
    const since = new Date(now - 30 * DAY).toISOString().slice(0, 10);
    const ev = (await env.DB.prepare("SELECT name, SUM(n) AS n FROM events_daily WHERE day >= ? GROUP BY name").bind(since).all()).results || [];
    let prospects = 0; try { prospects = await one("SELECT COUNT(*) AS n FROM prospects"); } catch { /* table absente */ }
    return json({
      users: await one("SELECT COUNT(*) AS n FROM users WHERE plan NOT LIKE 'attente%'"),
      plans: Object.fromEntries(plans.map(r => [r.plan, r.n])),
      trials: await one("SELECT COUNT(*) AS n FROM users WHERE stripe_sub IS NOT NULL AND trial_end > ?", now),
      paying: await one("SELECT COUNT(*) AS n FROM users WHERE stripe_sub IS NOT NULL AND plan != 'free' AND (trial_end IS NULL OR trial_end <= ?)", now),
      offered: await one("SELECT COUNT(*) AS n FROM users WHERE plan = 'offert'"),
      payFail: await one("SELECT COUNT(*) AS n FROM users WHERE stripe_sub IS NOT NULL AND pay_status IS NOT NULL").catch(() => 0),
      seance: await one("SELECT COUNT(*) AS n FROM users WHERE addons LIKE '%seance%'").catch(() => 0),
      new7: await one("SELECT COUNT(*) AS n FROM users WHERE created_at > ?", now - 7 * DAY),
      active7: await one("SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ?", now - 7 * DAY),
      leads: await one("SELECT COUNT(*) AS n FROM leads"),
      prospects,
      events30: Object.fromEntries(ev.map(r => [r.name, r.n]))
    });
  }

  if (p === "/api/admin/users" && m === "GET") {
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100), f = url.searchParams.get("f") || "";
    const where = ["u.plan NOT LIKE 'attente%'"], b = [];   // les places en attente ne sont pas des comptes
    if (q) { where.push("u.email LIKE ?"); b.push("%" + q.replace(/[%_]/g, "") + "%"); }
    if (f === "offert") where.push("u.plan = 'offert'");
    if (f === "free") where.push("u.plan = 'free'");
    if (f === "payfail") where.push("u.stripe_sub IS NOT NULL AND u.pay_status IS NOT NULL");   // paiement échoué : Stripe réessaie
    if (f === "seance") where.push("u.addons LIKE '%seance%'");                                // séance de démarrage payée
    if (f === "trial") { where.push("u.stripe_sub IS NOT NULL AND u.trial_end > ?"); b.push(now); }
    if (f === "paid") { where.push("u.stripe_sub IS NOT NULL AND u.plan != 'free' AND (u.trial_end IS NULL OR u.trial_end <= ?)"); b.push(now); }
    const rows = (await env.DB.prepare(
      "SELECT u.email, u.plan, u.tier, u.founder, u.created_at, u.last_seen_at, u.trial_end, u.stripe_customer, u.team_id, u.gift_until, u.gift_note, u.pay_status, u.addons, u.addons_at, u.lead_free, bk.size AS data_size, bk.updated_at AS data_at " +
      "FROM users u LEFT JOIN backups bk ON bk.user_id = u.id " + (where.length ? "WHERE " + where.join(" AND ") + " " : "") + "ORDER BY u.created_at DESC LIMIT 200"
    ).bind(...b).all()).results || [];
    return json({ users: rows });
  }

  /* Packs de prospection supplémentaires : activation manuelle admin en
     attendant le paiement Stripe du supplément, qui écrira dans la même
     table plume_packs (source = 'stripe'). pack = prospection_plus | leader | null (retrait). */
  if (p === "/api/admin/plume-pack" && m === "POST") {
    needConfirm();
    const t = await target();
    if (!t) throw new HttpError(404, "Compte introuvable.");
    const pack = body.pack ? String(body.pack) : null;
    if (pack && !PACKS[pack]) throw new HttpError(400, "Pack inconnu (prospection_plus ou leader).");
    const until = body.until ? Date.parse(String(body.until) + "T23:59:59") : null;
    if (body.until && (!until || until < now)) throw new HttpError(400, "La date de fin doit être dans le futur.");
    const granted = await setPack(env.DB, t.id, pack, { source: "admin", grantedBy: u.email, endsAt: until, now });
    await log("pack_prospection", email, pack ? pack + (until ? " jusqu'au " + new Date(until).toISOString().slice(0, 10) : "") : "retiré");
    return json({ ok: true, pack: granted });
  }
  if (p === "/api/admin/plume-pack" && m === "GET") {
    const q = String(url.searchParams.get("email") || "").trim().toLowerCase();
    const t = q ? await env.DB.prepare("SELECT id, email, plan FROM users WHERE email = ?").bind(q).first() : null;
    if (!t) throw new HttpError(404, "Compte introuvable.");
    return json({ ok: true, pack: await getPack(env.DB, t.id) });
  }

  if (p === "/api/admin/log" && m === "GET") {
    const rows = (await env.DB.prepare("SELECT at, admin, action, target, detail FROM admin_log ORDER BY at DESC LIMIT 100").all()).results || [];
    return json({ log: rows });
  }

  // Offrir un accès gratuit (à vie, ou jusqu'à une date). Crée le compte s'il n'existe pas.
  if (p === "/api/admin/gift" && m === "POST") {
    needConfirm();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
    const until = body.until ? Date.parse(String(body.until) + "T23:59:59") : null;
    if (body.until && (!until || until < now)) throw new HttpError(400, "La date de fin doit être dans le futur.");
    const note = String(body.note || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80);
    let t = await target();
    if (t && t.stripe_sub && t.plan !== "free") throw new HttpError(409, "Ce compte a déjà un abonnement payant : annulez-le d'abord dans Stripe si vous voulez l'offrir.");
    if (!t) {
      await env.DB.prepare("INSERT INTO users (id, email, plan, created_at, last_seen_at) VALUES (?, ?, 'free', ?, NULL)").bind(crypto.randomUUID(), email, now).run();
    }
    await env.DB.prepare("UPDATE users SET plan = 'offert', gift_until = ?, gift_note = ? WHERE email = ?").bind(until, note || null, email).run();
    await log("offrir", email, (until ? "jusqu'au " + new Date(until).toISOString().slice(0, 10) : "sans limite") + (note ? " · " + note : ""));
    let emailed = false;
    if (body.notify !== false) emailed = await giftEmail(env, url, email, until);
    return json({ ok: true, created: !t, emailed });
  }

  /* Équipes : la liste avec leur code (en cas de problème) et la création d'une équipe pour une tête de réseau */
  /* Qualité du coach : avis 👍/👎 des 30 derniers jours (sans aucun contenu de conversation) */
  if (p === "/api/admin/coach" && m === "GET") {
    const since = new Date(now - 30 * DAY).toISOString().slice(0, 10);
    const q = async col => ((await env.DB.prepare(`SELECT ${col} AS k, SUM(CASE WHEN rating > 0 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN rating < 0 THEN 1 ELSE 0 END) AS down FROM coach_feedback WHERE day >= ? GROUP BY ${col} ORDER BY COUNT(*) DESC`).bind(since).all()).results || []);
    const tot = await env.DB.prepare("SELECT SUM(CASE WHEN rating > 0 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN rating < 0 THEN 1 ELSE 0 END) AS down FROM coach_feedback WHERE day >= ?").bind(since).first();
    return json({ up: (tot && tot.up) || 0, down: (tot && tot.down) || 0, themes: await q("theme"), reasons: await q("reason"), models: await q("model"), versions: await q("version") });
  }
  if (p === "/api/admin/teams" && m === "GET") {
    const rows = (await env.DB.prepare(
      "SELECT t.id, t.name, t.code, t.created_at, t.price_month, t.price_year, t.merged_into, (SELECT p.name FROM teams p WHERE p.id = t.merged_into) AS parent_name, o.email AS owner, o.plan AS owner_plan, " +
      "(SELECT COUNT(*) FROM users x WHERE x.team_id = t.id AND x.plan != 'attente') AS members, (SELECT COUNT(*) FROM users x WHERE x.team_id = t.id AND x.plan IN ('equipe','offert')) AS active " +
      "FROM teams t LEFT JOIN users o ON o.id = t.owner_id ORDER BY t.created_at DESC LIMIT 300").all()).results || [];
    const origin = env.APP_ORIGIN || url.origin;
    return json({ teams: rows.map(r => ({ ...r, link: `${origin}/app/?rejoindre=${r.code}` })) });
  }
  /* Prix spécial d'une équipe (ex. 4,90 €/mois par personne) : s'applique aux nouveaux membres qui paient leur part avec le code */
  if (p === "/api/admin/team-price" && m === "POST") {
    needConfirm();
    const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    const c = v => { const x = Math.round(parseFloat(String(v == null ? "" : v).replace(",", ".")) * 100); return x >= 100 && x <= 100000 ? x : null; };
    const pm = c(body.month), py = c(body.year);
    const r = await env.DB.prepare("UPDATE teams SET price_month = ?, price_year = ? WHERE code = ?").bind(pm, py, code).run();
    if (!r.meta || !r.meta.changes) throw new HttpError(404, "Équipe introuvable.");
    await log("prix équipe", code, pm || py ? `${pm ? pm / 100 + " €/mois" : "–"} · ${py ? py / 100 + " €/an" : "–"}` : "prix normal");
    return json({ ok: true, month: pm, year: py });
  }
  /* Rattacher une équipe entière à un autre réseau (ex. Team Aura dans SD Marketing) : ses membres gardent leur organisation,
     sa responsable arrive sous la personne choisie, l'équipe d'origine est gardée (cachée) et son code mène au réseau parent */
  if (p === "/api/admin/team-attach" && m === "POST") {
    needConfirm();
    const cc = v => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    const child = await env.DB.prepare("SELECT id, name, owner_id, merged_into FROM teams WHERE code = ?").bind(cc(body.code)).first();
    const parent = await env.DB.prepare("SELECT id, name, owner_id, merged_into FROM teams WHERE code = ?").bind(cc(body.parent)).first();
    if (!child || !parent) throw new HttpError(404, "Équipe introuvable.");
    if (child.id === parent.id) throw new HttpError(400, "Choisissez deux équipes différentes.");
    if (child.merged_into) throw new HttpError(400, "Cette équipe est déjà rattachée à un réseau.");
    if (parent.merged_into) throw new HttpError(400, "Ce réseau est lui-même rattaché : choisissez le réseau du dessus.");
    let under = parent.owner_id;
    const ue = String(body.under || "").trim().toLowerCase();
    if (ue) { const uu = await env.DB.prepare("SELECT id, team_id FROM users WHERE email = ?").bind(ue).first();
      if (!uu || (uu.team_id !== parent.id && uu.id !== parent.owner_id)) throw new HttpError(400, "La personne du dessus doit faire partie du réseau choisi."); under = uu.id; }
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE team_id = ? OR id = ?").bind(child.id, child.owner_id).first();
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET team_id = ? WHERE team_id = ? OR id = ?").bind(parent.id, child.id, child.owner_id),
      env.DB.prepare("UPDATE users SET referred_by = ?, group_name = COALESCE(group_name, ?) WHERE id = ?").bind(under, child.name, child.owner_id),
      env.DB.prepare("UPDATE teams SET merged_into = ? WHERE id = ?").bind(parent.id, child.id),
      env.DB.prepare("UPDATE private_codes SET team_id = ?, under_id = COALESCE(under_id, ?) WHERE team_id = ?").bind(parent.id, child.owner_id, child.id)
    ]);
    await log("équipe rattachée", child.name, `dans ${parent.name}${ue ? " · sous " + ue : ""} · ${(n && n.n) || 0} personnes`);
    return json({ ok: true, moved: (n && n.n) || 0 });
  }
  if (p === "/api/admin/codes" && m === "GET") {
    return json({ codes: (await env.DB.prepare("SELECT c.*, t.name AS team_name, t.code AS team_code, u.email AS under_email, u.group_name AS under_group FROM private_codes c LEFT JOIN teams t ON t.id = c.team_id LEFT JOIN users u ON u.id = c.under_id ORDER BY c.created_at DESC LIMIT 200").all()).results || [] });
  }
  if (p === "/api/admin/code" && m === "POST") {
    needConfirm();
    const c = v => { const x = Math.round(parseFloat(String(v == null ? "" : v).replace(",", ".")) * 100); return x >= 100 && x <= 100000 ? x : null; };
    const pm = c(body.month), py = c(body.year);
    if (!pm && !py) throw new HttpError(400, "Indiquez au moins un prix (mois ou an).");
    const typed = String(body.prefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", rnd = crypto.getRandomValues(new Uint8Array(5));
    // Code choisi tel quel (ex. ORA) si « au hasard » n'est pas coché ; sinon début + 5 caractères au hasard (impossible à deviner)
    const exact = !!typed && body.random !== true;
    if (exact && typed.length < 3) throw new HttpError(400, "Le code doit faire au moins 3 lettres ou chiffres.");
    const code = exact ? typed : (typed || "BETA") + "-" + Array.from(rnd, b => abc[b % abc.length]).join("");
    if (await env.DB.prepare("SELECT code FROM private_codes WHERE code = ?").bind(code).first()) throw new HttpError(409, `Le code ${code} existe déjà : choisissez-en un autre, ou réactivez-le dans la liste.`);
    const max = Math.max(0, Math.min(10000, parseInt(body.max, 10) || 0)) || null;
    const label = String(body.label || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
    // Rattachement facultatif : une équipe, et la personne sous qui arriver (ex. SD Marketing, sous Team Aura)
    let teamId = null, underId = null;
    const tc = String(body.teamCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    if (tc) {
      const tm = await env.DB.prepare("SELECT id, owner_id FROM teams WHERE code = ?").bind(tc).first();
      if (!tm) throw new HttpError(404, "Équipe introuvable.");
      teamId = tm.id;
      const ue = String(body.under || "").trim().toLowerCase();
      if (ue) { const uu = await env.DB.prepare("SELECT id, team_id FROM users WHERE email = ?").bind(ue).first();
        if (!uu || (uu.team_id !== tm.id && uu.id !== tm.owner_id)) throw new HttpError(400, "La personne du dessus doit faire partie de cette équipe.");
        underId = uu.id; }
    }
    await env.DB.prepare("INSERT INTO private_codes (code, label, price_month, price_year, max_uses, uses, active, created_at, team_id, under_id) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?)").bind(code, label, pm, py, max, now, teamId, underId).run();
    await log("code privé", code, `${label} · ${pm ? pm / 100 + " €/mois" : "–"} · ${py ? py / 100 + " €/an" : "–"} · ${max ? max + " max" : "sans limite"}`);
    return json({ ok: true, code, link: `${env.APP_ORIGIN || url.origin}/app/?code=${code}` });
  }
  if (p === "/api/admin/code-send" && m === "POST") {
    needConfirm();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
    const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
    const pc = await env.DB.prepare("SELECT code, price_month, price_year FROM private_codes WHERE code = ? AND active = 1").bind(code).first();
    if (!pc) throw new HttpError(404, "Code introuvable ou désactivé.");
    if (!env.RESEND_API_KEY) throw new HttpError(503, "L'envoi d'emails n'est pas configuré.");
    const ok = await sendCodeMail(env, email, pc, `${env.APP_ORIGIN || url.origin}/app/?code=${pc.code}`);
    if (!ok) throw new HttpError(502, "L'email n'est pas parti. Réessayez dans un instant.");
    await log("code privé envoyé", email, pc.code);
    return json({ ok: true });
  }
  if (p === "/api/admin/code-active" && m === "POST") {
    needConfirm();
    const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
    const r = await env.DB.prepare("UPDATE private_codes SET active = ? WHERE code = ?").bind(body.active ? 1 : 0, code).run();
    if (!r.meta || !r.meta.changes) throw new HttpError(404, "Code introuvable.");
    await log("code privé", code, body.active ? "réactivé" : "désactivé");
    return json({ ok: true });
  }
  /* Organigramme : les membres d'une équipe, qui est sous qui, nom de groupe, lien d'invitation de chacun */
  if (p === "/api/admin/team-members" && m === "GET") {
    const code = String(url.searchParams.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    const t = await env.DB.prepare("SELECT id, name, code, owner_id, price_month FROM teams WHERE code = ?").bind(code).first();
    if (!t) throw new HttpError(404, "Équipe introuvable.");
    const rows = (await env.DB.prepare("SELECT id, email, plan, referred_by, group_name, ref_code, display_name FROM users WHERE team_id = ? ORDER BY created_at").bind(t.id).all()).results || [];
    const byId = new Map(rows.map(x => [x.id, x])), origin = env.APP_ORIGIN || url.origin;
    const out = [];
    for (const x of rows) {
      if (x.plan === "attente") { out.push({ email: x.email, plan: x.plan, spot: true, name: x.display_name || "Place en attente", owner: false, under: (byId.get(x.referred_by) || {}).email || null, group: x.group_name || "", link: "" }); continue; }
      const rc = x.ref_code || await h.ensureRefCode(env, x);
      out.push({ email: x.email, plan: x.plan, owner: x.id === t.owner_id, under: (byId.get(x.referred_by) || {}).email || null, group: x.group_name || "", link: `${origin}/app/?rejoindre=${t.code}&parrain=${rc}` });
    }
    return json({ team: { name: t.name, code: t.code, price: t.price_month }, members: out });
  }
  if (p === "/api/admin/place" && m === "POST") {
    needConfirm();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
    const code = String(body.teamCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    const team = await env.DB.prepare("SELECT id, name, owner_id FROM teams WHERE code = ?").bind(code).first();
    if (!team) throw new HttpError(404, "Équipe introuvable.");
    let t = await target();
    if (!t) { await env.DB.prepare("INSERT INTO users (id, email, plan, created_at, last_seen_at) VALUES (?, ?, 'free', ?, NULL)").bind(crypto.randomUUID(), email, now).run(); t = await target(); }
    const cur = await env.DB.prepare("SELECT team_id FROM users WHERE id = ?").bind(t.id).first();
    if (cur && cur.team_id && cur.team_id !== team.id) {
      const own = await env.DB.prepare("SELECT name FROM teams WHERE owner_id = ? AND id = ?").bind(t.id, cur.team_id).first();
      if (own) throw new HttpError(409, `Cette personne gère déjà l'équipe « ${own.name} ». Placez plutôt ses membres directement.`);
    }
    // « sous qui » : un membre de la même équipe ; on refuse une boucle (quelqu'un sous sa propre sous-équipe)
    let under = null;
    const ue = String(body.under || "").trim().toLowerCase();
    if (ue) {
      const uu = await env.DB.prepare("SELECT id, referred_by, team_id FROM users WHERE email = ?").bind(ue).first();
      if (!uu || (uu.team_id !== team.id && !(uu.id === team.owner_id))) throw new HttpError(400, "La personne du dessus doit faire partie de cette équipe.");
      if (uu.id === t.id) throw new HttpError(400, "Une personne ne peut pas être sous elle-même.");
      for (let p2 = uu.referred_by, n = 0; p2 && n < 50; n++) {
        if (p2 === t.id) throw new HttpError(400, "Impossible : cela ferait une boucle dans l'organigramme.");
        const r = await env.DB.prepare("SELECT referred_by FROM users WHERE id = ?").bind(p2).first(); p2 = r && r.referred_by;
      }
      under = uu.id;
    } else under = t.id === team.owner_id ? null : team.owner_id;
    const group = String(body.group || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || null;
    await env.DB.prepare("UPDATE users SET team_id = ?, referred_by = ?, group_name = ? WHERE id = ?").bind(team.id, under, group, t.id).run();
    if (body.gift === true && !(t.stripe_sub && t.plan !== "free")) await env.DB.prepare("UPDATE users SET plan = 'offert', gift_note = COALESCE(gift_note, ?) WHERE id = ?").bind("équipe " + team.name, t.id).run();
    await log("placement", email, `${team.name}${ue ? " · sous " + ue : ""}${group ? " · groupe " + group : ""}${body.gift === true ? " · accès offert" : ""}`);
    return json({ ok: true });
  }
  if (p === "/api/admin/invite-send" && m === "POST") {
    needConfirm();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
    if (!env.RESEND_API_KEY) throw new HttpError(503, "L'envoi d'emails n'est pas configuré.");
    const link = String(body.link || "");
    if (!/^https?:\/\/[^\s"<>]+\/app\/\?rejoindre=[A-Z0-9]+&parrain=[A-Za-z0-9]+$/.test(link)) throw new HttpError(400, "Lien d'invitation invalide.");
    const title = String(body.title || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80) || "Invitation Recharge";
    const ok = await sendInviteMail(env, email, title, link);
    if (!ok) throw new HttpError(502, "L'email n'est pas parti. Réessayez dans un instant.");
    await log("invitation envoyée", email, title);
    return json({ ok: true });
  }
  if (p === "/api/admin/team" && m === "POST") {
    needConfirm();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
    const name = String(body.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
    if (name.length < 2) throw new HttpError(400, "Donnez un nom à l'équipe.");
    let t = await target();
    if (!t) { await env.DB.prepare("INSERT INTO users (id, email, plan, created_at, last_seen_at) VALUES (?, ?, 'free', ?, NULL)").bind(crypto.randomUUID(), email, now).run(); t = await target(); }
    const teamId = await h.createTeam(env, t.id, name);
    if (body.giftOwner === true && !(t.stripe_sub && t.plan !== "free")) await env.DB.prepare("UPDATE users SET plan = 'offert', gift_note = COALESCE(gift_note, ?) WHERE id = ?").bind("tête de réseau", t.id).run();
    const team = await env.DB.prepare("SELECT name, code FROM teams WHERE id = ?").bind(teamId).first();
    await log("équipe", email, `${team.name} · code ${team.code}${body.giftOwner === true ? " · accès offert" : ""}`);
    return json({ ok: true, name: team.name, code: team.code, link: `${env.APP_ORIGIN || url.origin}/app/?rejoindre=${team.code}` });
  }

  if (p === "/api/admin/ungift" && m === "POST") {
    needConfirm();
    const t = await target();
    if (!t || t.plan !== "offert") throw new HttpError(400, "Ce compte n'a pas d'accès offert.");
    await env.DB.prepare("UPDATE users SET plan = 'free', gift_until = NULL WHERE id = ?").bind(t.id).run();
    await log("retirer l'accès offert", email);
    return json({ ok: true });
  }

  // Renvoyer un code de connexion à quelqu'un qui est bloqué
  if (p === "/api/admin/link" && m === "POST") {
    needConfirm();
    await h.requestLink(request, env, url, { email });
    await log("renvoyer un code", email);
    return json({ ok: true });
  }

  // Recommandation à 25 % : montants à verser (dès 20 €), IBAN en clair pour le virement, puis « Marquer comme versé »
  /* 15/12 · Recommandation à 25 % : est-elle bien branchée ? (présence des secrets seulement, jamais leur valeur) */
  if (p === "/api/admin/affil" && m === "GET") {   // demandes d'affiliation entre équipes : qui demande, à quelle équipe, réponse
    let rows = []; try { rows = (await env.DB.prepare(`SELECT a.id, a.status, a.note, a.created_at, a.decided_at, f.email AS from_email, f.display_name AS from_name, ft.name AS from_team, tt.name AS to_team, o.email AS to_email
      FROM affil_requests a LEFT JOIN users f ON f.id = a.from_user LEFT JOIN teams ft ON ft.id = a.from_team LEFT JOIN teams tt ON tt.id = a.to_team LEFT JOIN users o ON o.id = tt.owner_id ORDER BY a.created_at DESC LIMIT 50`).all()).results || []; } catch (e) { rows = []; }
    return json({ requests: rows });
  }
  if (p === "/api/admin/rec-status" && m === "GET") {
    const one = async (sql, ...b) => { try { return (await env.DB.prepare(sql).bind(...b).first()) || {}; } catch { return {}; } };
    const g = await one("SELECT COUNT(*) AS n, MAX(created_at) AS last, SUM(CASE WHEN statut != 'annule' THEN montant ELSE 0 END) AS total FROM gains");
    const r = await one("SELECT COUNT(*) AS n FROM users WHERE rec_by IS NOT NULL AND rec_by != ''");
    return json({ rate: RATE, stripe: !!env.STRIPE_SECRET_KEY, webhook: !!env.STRIPE_WEBHOOK_SECRET, iban: !!env.IBAN_KEY,
      gains: g.n || 0, lastGain: g.last || null, total: g.total || 0, recommended: r.n || 0 });
  }
  if (p === "/api/admin/payouts" && m === "GET") {
    const rows = ((await env.DB.prepare("SELECT u.id, u.email, u.iban_enc, u.iban_name, SUM(g.montant) AS total, COUNT(*) AS n FROM gains g JOIN users u ON u.id = g.beneficiaire_id WHERE g.statut = 'a_verser' GROUP BY u.id ORDER BY total DESC LIMIT 200").all()).results) || [];
    const out = [];
    for (const r of rows) out.push({ id: r.id, email: r.email, total: r.total, n: r.n, ready: r.total >= MIN_PAYOUT, iban: r.iban_enc ? await ibanDecrypt(env, r.iban_enc) : null, name: r.iban_name || "" });
    const requests = ((await env.DB.prepare("SELECT email, team_request_at FROM users WHERE team_request_at IS NOT NULL AND team_id IS NULL ORDER BY team_request_at DESC LIMIT 50").all().catch(() => ({ results: [] }))).results) || [];
    return json({ min: MIN_PAYOUT, payouts: out, teamRequests: requests });
  }
  if (p === "/api/admin/payout-done" && m === "POST") {
    needConfirm();
    const id = String(body.id || "");
    const r = await env.DB.prepare("UPDATE gains SET statut = 'verse', updated_at = ? WHERE beneficiaire_id = ? AND statut = 'a_verser'").bind(now, id).run();
    await log("versement recommandation", id, `${(r.meta && r.meta.changes) || 0} lignes`);
    return json({ ok: true, rows: (r.meta && r.meta.changes) || 0 });
  }
  // Changer la personne qui touche sur quelqu'un (seul le back-office le peut)
  if (p === "/api/admin/rec-by" && m === "POST") {
    needConfirm();
    const t = await target(); if (!t) throw new HttpError(404, "Compte introuvable.");
    const by = String(body.by || "").trim().toLowerCase();
    const b = by ? await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(by).first() : null;
    if (by && !b) throw new HttpError(404, "La personne qui recommande est introuvable.");
    if (b && b.id === t.id) throw new HttpError(400, "Une personne ne peut pas se recommander elle-même.");
    await env.DB.prepare("UPDATE users SET rec_by = ? WHERE id = ?").bind(b ? b.id : null, t.id).run();
    await log("recommandation : bénéficiaire", email, by || "aucun");
    return json({ ok: true });
  }

  // Supprimer un compte et toutes ses données (droit à l'effacement)
  if (p === "/api/admin/delete" && m === "POST") {
    if (String(body.confirm || "").trim().toUpperCase() !== "SUPPRIMER") throw new HttpError(400, "Tapez SUPPRIMER pour confirmer.");
    const t = await target();
    if (!t) throw new HttpError(404, "Compte introuvable.");
    if (t.email === u.email) throw new HttpError(400, "Vous ne pouvez pas supprimer votre propre compte d'ici.");
    await h.deleteUserData(env, t);
    await log("supprimer le compte", email);
    return json({ ok: true });
  }

  throw new HttpError(404, "Introuvable.");
}

async function giftEmail(env, url, email, until) {
  if (!env.RESEND_API_KEY) return false;
  const origin = env.APP_ORIGIN || url.origin, link = `${origin}/app/#connexion`;
  const dur = until ? `jusqu'au ${new Date(until).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })}` : "sans limite de durée";
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5f2;font-family:Arial,Helvetica,sans-serif;color:#101312">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px">
    <p style="font-size:22px;font-weight:bold;line-height:1.3;margin:0 0 12px">Un accès à Recharge vous est offert</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 20px">Vous avez accès à toute l'appli Recharge, gratuitement, ${dur}. Aucune carte bancaire n'est demandée.</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 8px"><b>Pour vous connecter :</b></p>
    <ol style="font-size:16px;line-height:1.6;margin:0 0 22px;padding-left:20px"><li>Appuyez sur le bouton ci-dessous.</li><li>Tapez cette adresse email : <b>${email.replace(/[<>&"]/g, "")}</b></li><li>Recopiez le code à 6 chiffres reçu par email.</li></ol>
    <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:999px">Ouvrir Recharge</a></p>
    <p style="font-size:13px;color:#6b706e;line-height:1.5;margin:0">Vous n'attendiez pas cet email ? Ignorez-le simplement : rien ne se passe sans vous.</p>
  </div></body></html>`;
  const text = `Un accès à Recharge vous est offert, ${dur}, sans carte bancaire.\n\nPour vous connecter : ouvrez ${link}, tapez votre email (${email}), puis le code à 6 chiffres reçu par email.`;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: "Un accès à Recharge vous est offert", html, text }) });
    if (!r.ok) { console.error("admin: email offert", r.status); return false; }
    return true;
  } catch (e) { return false; }
}

/* Code privé envoyé par email depuis le back-office */
async function sendCodeMail(env, email, pc, link) {
  const eu = c => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " €";
  const price = [pc.price_month ? eu(pc.price_month) + " par mois" : "", pc.price_year ? eu(pc.price_year) + " par an" : ""].filter(Boolean).join(" ou ");
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5f2"><div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1c1a22">
    <p style="font-size:20px;font-weight:bold;margin:0 0 14px">Un tarif réservé pour vous</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 14px">Valentin, le fondateur de Recharge, vous offre le <b>tarif bêta fondateur</b> : l'offre Pro à <b>${price}</b>, au lieu du prix normal.</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 14px">Recharge vous dit chaque jour quels clients relancer, au bon moment, avec le message prêt à envoyer.</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 22px">Sans engagement, résiliable en ligne. Votre code : <b>${pc.code}</b></p>
    <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:999px">Profiter du tarif</a></p>
    <p style="font-size:13px;color:#6b706e;line-height:1.5;margin:0">Ce tarif est personnel : merci de ne pas le partager. Vous n'attendiez pas cet email ? Ignorez-le simplement.</p>
  </div></body></html>`;
  const text = `Valentin, le fondateur de Recharge, vous offre le tarif bêta fondateur : l'offre Pro à ${price}.\nSans engagement, résiliable en ligne.\nVotre code : ${pc.code}\nPour en profiter : ${link}`;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: "Votre tarif bêta fondateur Recharge", html, text }) });
    if (!r.ok) { console.error("admin: email code privé", r.status); return false; }
    return true;
  } catch (e) { return false; }
}

/* Invitation dans un groupe d'équipe (ex. « Team Aura · invitation · prix bêta fondateur ») */
async function sendInviteMail(env, email, title, link) {
  const e = x => String(x).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const html = `<!doctype html><html><body style="margin:0;background:#f7f5f2"><div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1c1a22">
    <p style="font-size:20px;font-weight:bold;margin:0 0 14px">${e(title)}</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 14px">Vous êtes invité à rejoindre l'équipe sur Recharge, au tarif réservé.</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 14px">Recharge vous dit chaque jour quels clients relancer, au bon moment, avec le message prêt à envoyer.</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 22px">Sans engagement, résiliable en ligne.</p>
    <p style="margin:0 0 24px"><a href="${e(link)}" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:999px">Rejoindre l'équipe</a></p>
    <p style="font-size:13px;color:#6b706e;line-height:1.5;margin:0">Cette invitation est personnelle. Vous n'attendiez pas cet email ? Ignorez-le simplement.</p>
  </div></body></html>`;
  const text = `${title}\n\nVous êtes invité à rejoindre l'équipe sur Recharge, au tarif réservé.\nPour rejoindre : ${link}`;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: title, html, text }) });
    if (!r.ok) { console.error("admin: invitation", r.status); return false; }
    return true;
  } catch (err) { return false; }
}
