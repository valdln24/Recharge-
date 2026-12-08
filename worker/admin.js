// Recharge · back-office (GET/POST /api/admin/...)
// Réservé aux adresses listées dans ADMIN_EMAILS (variable Cloudflare, séparées par des virgules).
// On se connecte comme dans l'appli (email + code) ; toute autre personne reçoit « Introuvable ».
// Chaque action qui change quelque chose exige une confirmation explicite et est notée dans admin_log.
// Aucun secret ici.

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

  if (p === "/api/admin/overview" && m === "GET") {
    const one = async (sql, ...b) => ((await env.DB.prepare(sql).bind(...b).first()) || {}).n || 0;
    const plans = (await env.DB.prepare("SELECT plan, COUNT(*) AS n FROM users GROUP BY plan").all()).results || [];
    const since = new Date(now - 30 * DAY).toISOString().slice(0, 10);
    const ev = (await env.DB.prepare("SELECT name, SUM(n) AS n FROM events_daily WHERE day >= ? GROUP BY name").bind(since).all()).results || [];
    let prospects = 0; try { prospects = await one("SELECT COUNT(*) AS n FROM prospects"); } catch { /* table absente */ }
    return json({
      users: await one("SELECT COUNT(*) AS n FROM users"),
      plans: Object.fromEntries(plans.map(r => [r.plan, r.n])),
      trials: await one("SELECT COUNT(*) AS n FROM users WHERE stripe_sub IS NOT NULL AND trial_end > ?", now),
      paying: await one("SELECT COUNT(*) AS n FROM users WHERE stripe_sub IS NOT NULL AND plan != 'free' AND (trial_end IS NULL OR trial_end <= ?)", now),
      offered: await one("SELECT COUNT(*) AS n FROM users WHERE plan = 'offert'"),
      new7: await one("SELECT COUNT(*) AS n FROM users WHERE created_at > ?", now - 7 * DAY),
      active7: await one("SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ?", now - 7 * DAY),
      leads: await one("SELECT COUNT(*) AS n FROM leads"),
      prospects,
      events30: Object.fromEntries(ev.map(r => [r.name, r.n]))
    });
  }

  if (p === "/api/admin/users" && m === "GET") {
    const q = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100), f = url.searchParams.get("f") || "";
    const where = [], b = [];
    if (q) { where.push("u.email LIKE ?"); b.push("%" + q.replace(/[%_]/g, "") + "%"); }
    if (f === "offert") where.push("u.plan = 'offert'");
    if (f === "free") where.push("u.plan = 'free'");
    if (f === "trial") { where.push("u.stripe_sub IS NOT NULL AND u.trial_end > ?"); b.push(now); }
    if (f === "paid") { where.push("u.stripe_sub IS NOT NULL AND u.plan != 'free' AND (u.trial_end IS NULL OR u.trial_end <= ?)"); b.push(now); }
    const rows = (await env.DB.prepare(
      "SELECT u.email, u.plan, u.tier, u.founder, u.created_at, u.last_seen_at, u.trial_end, u.stripe_customer, u.team_id, u.gift_until, u.gift_note, bk.size AS data_size, bk.updated_at AS data_at " +
      "FROM users u LEFT JOIN backups bk ON bk.user_id = u.id " + (where.length ? "WHERE " + where.join(" AND ") + " " : "") + "ORDER BY u.created_at DESC LIMIT 200"
    ).bind(...b).all()).results || [];
    return json({ users: rows });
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
      "SELECT t.id, t.name, t.code, t.created_at, t.price_month, t.price_year, o.email AS owner, o.plan AS owner_plan, " +
      "(SELECT COUNT(*) FROM users x WHERE x.team_id = t.id) AS members, (SELECT COUNT(*) FROM users x WHERE x.team_id = t.id AND x.plan IN ('equipe','offert')) AS active " +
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
  if (p === "/api/admin/codes" && m === "GET") {
    return json({ codes: (await env.DB.prepare("SELECT * FROM private_codes ORDER BY created_at DESC LIMIT 200").all()).results || [] });
  }
  if (p === "/api/admin/code" && m === "POST") {
    needConfirm();
    const c = v => { const x = Math.round(parseFloat(String(v == null ? "" : v).replace(",", ".")) * 100); return x >= 100 && x <= 100000 ? x : null; };
    const pm = c(body.month), py = c(body.year);
    if (!pm && !py) throw new HttpError(400, "Indiquez au moins un prix (mois ou an).");
    const prefix = String(body.prefix || "BETA").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || "BETA";
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", rnd = crypto.getRandomValues(new Uint8Array(5));
    const code = prefix + "-" + Array.from(rnd, b => abc[b % abc.length]).join("");   // suffixe au hasard : impossible à deviner
    const max = Math.max(0, Math.min(10000, parseInt(body.max, 10) || 0)) || null;
    const label = String(body.label || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
    await env.DB.prepare("INSERT INTO private_codes (code, label, price_month, price_year, max_uses, uses, active, created_at) VALUES (?, ?, ?, ?, ?, 0, 1, ?)").bind(code, label, pm, py, max, now).run();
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
    <p style="font-size:16px;line-height:1.5;margin:0 0 22px">7 jours d'essai gratuit, sans engagement, résiliable en ligne. Votre code : <b>${pc.code}</b></p>
    <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:999px">Profiter du tarif</a></p>
    <p style="font-size:13px;color:#6b706e;line-height:1.5;margin:0">Ce tarif est personnel : merci de ne pas le partager. Vous n'attendiez pas cet email ? Ignorez-le simplement.</p>
  </div></body></html>`;
  const text = `Valentin, le fondateur de Recharge, vous offre le tarif bêta fondateur : l'offre Pro à ${price}.\n7 jours d'essai gratuit, sans engagement.\nVotre code : ${pc.code}\nPour en profiter : ${link}`;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: "Votre tarif bêta fondateur Recharge", html, text }) });
    if (!r.ok) { console.error("admin: email code privé", r.status); return false; }
    return true;
  } catch (e) { return false; }
}
