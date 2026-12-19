// Recharge · serveur (Cloudflare Worker)
// - Sert le site et l'appli (dossier public/) via la liaison ASSETS.
// - API des comptes légers : connexion par lien envoyé par email (sans mot de passe), sauvegarde des données, suppression du compte.
// - Coach IA (worker/coach.js) : analyse une question ou une capture et propose une réponse.
// Aucun secret dans ce fichier : RESEND_API_KEY et ANTHROPIC_API_KEY sont des secrets Cloudflare (Variables et secrets).

import { transcribe, VoiceError } from "./voice.js";
import { founderDrop } from "./founderdrop.js";
import { coach, CoachError, Quota, THEMES, PROMPT_VERSION, coachSettings } from "./coach.js";
import { TIERS, EXTRA_SEAT, FOUNDER_SLOTS, MAX_SEATS, PRICING, founderDateOk, chargeFirstEuro, EXIT } from "./billing.js";
import { importDocs, ImportError } from "./importer.js";
import { playbookSignup, playbookDownload, playbookUnsubscribe, adminProspects, PlaybookError } from "./playbook.js";
import { Store, storeDb } from "./store.js";
import { sameKey } from "./util.js";
import { plumeRoute } from "./plume.js";
import { trialReminders, welcomeEmail, founderNotices, cancelEmail } from "./reminders.js";
import { morningDigest, digestOff } from "./digest.js";
import { teamMinCheck, toNormalPrice, switchPart } from "./teammin.js";
import { leadFreeCheck, directPayers, LEAD_FREE_AT } from "./leadfree.js";
import { adminRoute, isAdmin } from "./admin.js";
import { prospectSearch, METIERS } from "./prospect-search.js";
import { memberPeriods } from "./periods.js";
import { stripeWebhook, recSummary, gainsSweep, ibanOk, ibanEncrypt, RATE as REC_RATE, MIN_PAYOUT } from "./gains.js";
import { checkout, confirm, portal, refreshPlan, cancelSub, pauseSub, BillingError, stripe as stripeApi, netAmount as netAmountOf } from "./billing.js";
export { Quota, Store };

const LOGIN_TTL = 15 * 60 * 1000;              // un lien de connexion vaut 15 minutes
const SESSION_TTL = 180 * 24 * 3600 * 1000;     // une session vaut 180 jours (prolongée à l'usage)
const MAX_BACKUP = 4 * 1024 * 1024;             // 4 Mo de données (non compressées) au maximum
const MAX_LINKS_PER_HOUR = 5;                   // limite d'envois de liens par adresse email

// Adresse où renvoyer la vendeuse (lien de connexion, retour de paiement) : celle sur laquelle elle travaille déjà,
// car ses données sont gardées dans le navigateur, à cette adresse précise. Exception : api. et www. renvoient
// vers l'adresse publique (APP_ORIGIN). Les liens à partager (parrainage, équipe, Playbook) utilisent toujours APP_ORIGIN.
const sameOrigin = (env, url) => /^(api|www)\./.test(url.hostname) ? (env.APP_ORIGIN || url.origin) : url.origin;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Vérification Google Search Console : servie telle quelle à l'adresse exacte (sans la redirection .html des fichiers statiques)
    if (url.pathname === "/google38f3b47e2047b0ef.html") return new Response("google-site-verification: google38f3b47e2047b0ef.html", { headers: { "content-type": "text/html; charset=utf-8" } });
    const isPlaybook = url.pathname.startsWith("/playbook/");
    if (!url.pathname.startsWith("/api/") && !isPlaybook) return env.ASSETS.fetch(request);
    // Pas de base D1 branchée : les comptes vivent dans le stockage Cloudflare créé automatiquement
    if (!env.DB && env.STORE) env = { ...env, DB: storeDb(env) };
    // Le Playbook PDF : uniquement avec un lien de téléchargement personnel
    if (isPlaybook) { try { return env.DB ? await playbookDownload(request, env, url) : Response.redirect(url.origin + "/", 302); } catch (e) { console.error("playbook", e && e.message); return new Response("Le Playbook est momentanément indisponible.", { status: 503 }); } }
    try {
      const res = await route(request, env, url, ctx);
      res.headers.set("Cache-Control", "no-store");
      res.headers.set("X-Content-Type-Options", "nosniff");
      res.headers.set("X-Frame-Options", "DENY");
      res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      return res;
    } catch (e) {
      if (e instanceof HttpError || e instanceof VoiceError || e instanceof CoachError || e instanceof ImportError || e instanceof BillingError || e instanceof PlaybookError) return json({ error: e.message }, e.status);
      console.error("API", url.pathname, e && e.stack || e);   // visible dans Cloudflare › Observabilité
      return json({ error: "Une erreur est survenue. Réessayez dans un instant." }, 500);
    }
  },
  // Chaque heure : email de rappel 7 jours avant la fin de l'essai
  async scheduled(event, env, ctx) {
    if (!env.DB && env.STORE) env = { ...env, DB: storeDb(env) };
    ctx.waitUntil(trialReminders(env).then(r => console.log("rappel J-7", JSON.stringify(r))).catch(e => console.error("rappel J-7", e && e.message)));
    ctx.waitUntil(founderNotices(env).then(r => console.log("fin prix fondateur", JSON.stringify(r))).catch(e => console.error("fin prix fondateur", e && e.message)));
    ctx.waitUntil(teamMinCheck(env).then(r => (r.warned || r.down || r.up) && console.log("règle des 5", JSON.stringify(r))).catch(e => console.error("règle des 5", e && e.message)));
    ctx.waitUntil(gainsSweep(env).then(r => (r.cancelled || r.toPay) && console.log("recommandation", JSON.stringify(r))).catch(e => console.error("recommandation", e && e.message)));
    ctx.waitUntil(leadFreeCheck(env).then(r => (r.on || r.off) && console.log("tête offerte", JSON.stringify(r))).catch(e => console.error("tête offerte", e && e.message)));
    ctx.waitUntil(founderDrop(env).then(r => (r.lowered || r.yearly || r.errors) && console.log("baisse prix fondateur", JSON.stringify(r))).catch(e => console.error("baisse prix fondateur", e && e.message)));   // grille du 19/12
    ctx.waitUntil(morningDigest(env, false, { memberStats }).then(r => r.sent && console.log("email du matin", JSON.stringify(r))).catch(e => console.error("email du matin", e && e.message)));
  }
};

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

async function route(request, env, url, ctx) {
  const m = request.method, p = url.pathname;
  if (p === "/api/stripe/webhook" && m === "POST") return stripeWebhook(env, request);   // recommandation à 25 % (worker/gains.js)
  if (p === "/api/health") return json({ ok: true, accounts: !!env.DB && (!!env.RESEND_API_KEY || env.DEV_SHOW_LINK === "true"), billing: !!env.DB && !!env.STRIPE_SECRET_KEY, coach: !!env.ANTHROPIC_API_KEY });
  /* Avis 👍/👎 sur une réponse du coach : compte connecté obligatoire, mais rien n'est rattaché au compte ni à la conversation */
  if (p === "/api/coach/feedback" && m === "POST") {
    await auth(request, env);
    const b = await readJson(request), REASONS = ["utile", "generique", "faux", "ton", "long", "autre"];
    const rating = b.rating === 1 ? 1 : b.rating === -1 ? -1 : 0;
    if (!rating) throw new HttpError(400, "Avis invalide.");
    const reason = REASONS.includes(b.reason) ? b.reason : null, theme = THEMES.includes(b.theme) ? b.theme : "autre";
    const mode = b.mode === "local" ? "local" : "chat", model = String(b.model || "").replace(/[^a-z0-9.-]/g, "").slice(0, 40), v = String(b.v || PROMPT_VERSION).replace(/[^0-9-]/g, "").slice(0, 12);
    await env.DB.prepare("INSERT INTO coach_feedback (at, day, rating, reason, theme, mode, model, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(Date.now(), new Date().toISOString().slice(0, 10), rating, reason, theme, mode, model || null, v).run();
    return json({ ok: true });
  }
  if (p === "/api/coach" && m === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) throw new HttpError(403, "Origine refusée.");
    let plan = "free", who = null;
    if (env.DB && (request.headers.get("Authorization") || "").startsWith("Bearer ")) { try { who = await auth(request, env); plan = planOf(env, who); } catch { /* non connecté : version gratuite */ } }
    if (request.headers.get("X-Stream") === "1") {   // réponse en direct (16/12) : une ligne JSON par morceau, puis {done} ou {err}
      const { readable, writable } = new TransformStream(), w = writable.getWriter(), enc = new TextEncoder();
      const send = o => w.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => {});
      ctx.waitUntil((async () => {
        try { const out = await coach(request, env, plan, who, ctx, send); await send({ done: out }); }
        catch (e) { if (!(e instanceof CoachError)) console.error("coach direct", e && e.message); await send({ err: e instanceof CoachError ? e.status : 500, error: e instanceof CoachError ? e.message : "Le coach ne répond pas pour le moment. Réessayez dans un instant." }); }
        finally { try { await w.close(); } catch { /* déjà fermé */ } }
      })());
      return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }
    return json(await coach(request, env, plan, who, ctx));
  }
  /* Note vocale (17/12) : l'audio part en texte (worker/voice.js), compte connecté obligatoire */
  if (p === "/api/voice" && m === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) throw new HttpError(403, "Origine refusée.");
    if (!env.DB) throw new HttpError(503, "La base de données n'est pas encore branchée.");
    return json(await transcribe(request, env, await auth(request, env)));
  }
  if (p === "/api/import" && m === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) throw new HttpError(403, "Origine refusée.");
    let plan = "free";
    if (env.DB && (request.headers.get("Authorization") || "").startsWith("Bearer ")) { try { plan = planOf(env, await auth(request, env)); } catch { /* non connecté : essai */ } }
    return json(await importDocs(request, env, plan));
  }
  if (!env.DB) throw new HttpError(503, "La base de données n'est pas encore branchée.");
  // Même origine uniquement pour les écritures (protection contre les requêtes d'autres sites).
  // Exception /api/plume/* : API externe authentifiée par la clé X-Plume-Key (worker/plume.js,
  // comparaison en temps constant), sans session navigateur — le garde d'origine ne s'y applique pas.
  if (m !== "GET" && !p.startsWith("/api/plume/")) {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) throw new HttpError(403, "Origine refusée.");
  }
  if (p === "/api/event" && m === "POST") return trackEvent(request, env);
  if (p === "/api/playbook" && m === "POST") return playbookSignup(request, env, url, ctx);
  if (p === "/api/playbook/desinscription" && (m === "GET" || m === "POST")) return playbookUnsubscribe(request, env, url);
  if (p === "/api/admin/prospects" && (m === "GET" || m === "DELETE")) return adminProspects(request, env, url, await adminSession(request, env));
  if (p.startsWith("/api/admin/")) return adminRoute(p, m, request, env, url, { auth, json, HttpError, readJson, requestLink, deleteUserData, createTeam, ensureRefCode });
  if (p === "/api/lead" && m === "POST") return saveLead(request, env, url);
  if (p === "/api/stats" && m === "GET") return stats(request, env);
  if (p.startsWith("/api/plume/")) return plumeRoute(p, m, request, env, url, { auth, json, HttpError, readJson });
  if (p === "/api/referral" && m === "GET") return referral(request, env, url);
  if (p === "/api/rec" && m === "GET") return recInfo(request, env, url);
  if (p === "/api/rec/iban" && m === "POST") return recIban(request, env);
  if (p === "/api/team/lead-request" && m === "POST") return teamLeadRequest(request, env);
  if (p === "/api/team/affil" && m === "POST") return teamAffil(request, env, url);
  if (p === "/api/team/arrival" && m === "POST") return teamArrival(request, env);
  if (p === "/api/auth/request" && m === "POST") return requestLink(request, env, url);
  if (p === "/api/auth/verify" && m === "POST") return verifyLink(request, env);
  if (p === "/api/auth/logout" && m === "POST") return logout(request, env);
  if (p === "/api/me" && m === "GET") return me(request, env);
  if (p === "/api/data" && m === "GET") return getData(request, env);
  if (p === "/api/data" && m === "PUT") return putData(request, env);
  if (p === "/api/account" && m === "DELETE") return deleteAccount(request, env, url);
  if (p === "/api/handover" && m === "GET") return handoverList(request, env);
  if (p === "/api/handover/ack" && m === "POST") return handoverAck(request, env);
  if (p === "/api/billing/checkout" && m === "POST") return billingCheckout(request, env, url);
  if (p === "/api/offers" && m === "GET") return offers(request, env, url);
  if (p === "/api/offers/exit" && m === "POST") return exitStart(request, env);
  if (p === "/api/code" && m === "GET") { const c = await privateCode(env, url.searchParams.get("c")); if (!c) throw new HttpError(404, "Ce code n'est pas valable.");
    let team = null;
    if (c.team_id) { const t = await env.DB.prepare("SELECT name, code FROM teams WHERE id = ?").bind(c.team_id).first();
      const un = c.under_id ? await env.DB.prepare("SELECT email, group_name FROM users WHERE id = ?").bind(c.under_id).first() : null;
      if (t) team = { name: t.name, code: t.code, group: un ? (un.group_name || un.email.split("@")[0]) : "" }; }
    return json({ code: c.code, month: c.price_month, year: c.price_year, team }); }
  if (p === "/api/prospect/metiers" && m === "GET") return json({ metiers: Object.entries(METIERS).map(([k, v]) => ({ k, label: v.label })) });
  if (p === "/api/prospect/search" && m === "GET") { const u = await auth(request, env); const r = await prospectSearch(env, u, planOf(env, u), url); return json(r.body, r.status); }
  if (p === "/api/team" && m === "GET") return teamInfo(request, env, url);
  if (p === "/api/team/join" && m === "POST") return teamJoin(request, env);
  if (p === "/api/team/create" && m === "POST") return teamCreateFree(request, env, url);
  if (p === "/api/team/peek" && m === "GET") return teamPeek(env, url);
  if (p === "/api/team/share" && m === "POST") return teamShare(request, env);
  if (p === "/api/team/place" && m === "POST") return teamPlace(request, env);
  if (p === "/api/team/spot" && m === "POST") return teamSpot(request, env, url);
  if (p === "/api/team/spot-info" && m === "GET") return teamSpotInfo(env, url);
  if (p === "/api/team/claim" && m === "POST") return teamClaim(request, env);
  if (p === "/api/team/request" && m === "POST") return teamRequest(request, env);
  if (p === "/api/team/request-answer" && m === "POST") return teamRequestAnswer(request, env);
  if (p === "/api/team/leave" && m === "POST") return teamLeave(request, env);
  if (p === "/api/team/challenge" && m === "POST") return teamChallenge(request, env);
  if (p === "/api/team/challenges" && m === "POST") return teamChallenges(request, env);
  if (p === "/api/team/bravo" && m === "POST") return teamBravo(request, env);
  if (p === "/api/team/kudos" && m === "GET") return teamKudos(request, env);
  if (p === "/api/team/invite" && m === "POST") return teamInvite(request, env, url);
  if (p === "/api/team/remove" && m === "POST") return teamRemove(request, env);
  if (p === "/api/billing/confirm" && m === "POST") return billingConfirm(request, env);
  if (p === "/api/billing/portal" && m === "POST") return billingPortal(request, env, url);
  if (p === "/api/billing/pause" && m === "POST") return billingPause(request, env);
  if (p === "/api/billing/start-now" && m === "POST") return billingStartNow(request, env);
  if (p === "/api/billing/status" && m === "GET") return billingStatus(request, env);
  if (p === "/api/billing/cancel" && m === "POST") return billingCancel(request, env, url);
  if (p === "/api/digest/off" && (m === "GET" || m === "POST")) return digestOff(request, env, url, sameKey);
  if (p === "/api/digest" && (m === "GET" || m === "POST")) return digestPref(request, env, m);
  throw new HttpError(404, "Introuvable.");
}

/* ---------- Outils ---------- */
const now = () => Date.now();
function randomToken(bytes = 32) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function readJson(request, max = 64 * 1024) {
  const len = +request.headers.get("Content-Length") || 0;
  if (len > max) throw new HttpError(413, "Données trop volumineuses.");
  const text = await request.text();
  if (text.length > max) throw new HttpError(413, "Données trop volumineuses.");
  try { return JSON.parse(text || "{}"); } catch { throw new HttpError(400, "Requête invalide."); }
}
const cleanEmail = v => String(v || "").trim().toLowerCase();
const validEmail = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

async function gzip(text) {
  const cs = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(cs).arrayBuffer());
}
async function gunzip(bytes) {
  const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(ds).text();
}

/* Session : jeton dans l'en-tête Authorization: Bearer … */
async function auth(request, env) {
  const h = request.headers.get("Authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token || token.length > 200) throw new HttpError(401, "Connexion nécessaire.");
  const row = await env.DB.prepare(
    "SELECT s.token_hash, s.expires_at, u.id, u.email, u.plan, u.created_at, u.stripe_customer, u.stripe_sub, u.plan_checked_at, u.tier, u.founder, u.team_id, u.gift_until, u.team_share, u.team_pro, u.pay_status, u.from_pro FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?"
  ).bind(await sha256(token)).first();
  if (!row || row.expires_at < now()) throw new HttpError(401, "Votre connexion a expiré. Reconnectez-vous.");
  // Prolonge la session et note la dernière activité (au plus une fois par heure)
  if (row.expires_at - now() < SESSION_TTL - 3600 * 1000) {
    await env.DB.batch([
      env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").bind(now() + SESSION_TTL, row.token_hash),
      env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(now(), row.id)
    ]);
  }
  // Accès offert depuis le back-office : il s'arrête tout seul à sa date de fin
  if (row.plan === "offert" && row.gift_until && row.gift_until < now()) {
    await env.DB.prepare("UPDATE users SET plan = 'free' WHERE id = ? AND plan = 'offert'").bind(row.id).run();
    row.plan = "free";
  }
  // Équipe : chaque membre a son propre abonnement (sa part). Être dans une équipe ne donne plus accès à lui seul.
  const plan = await refreshPlan(env, env.DB, row);
  return { id: row.id, email: row.email, plan, createdAt: row.created_at, tokenHash: row.token_hash, stripe_customer: row.stripe_customer, stripe_sub: row.stripe_sub, tier: row.tier, founder: !!row.founder, team_id: row.team_id };
}
const isPaid = u => ["recharge", "fondatrice", "equipe", "starter", "pro", "essentiel", "offert"].includes(u.plan);
/* Les comptes du back-office (secret ADMIN_EMAILS) ont toute l'appli, coach compris, sans payer */
const planOf = (env, u) => (u && !isPaid(u) && isAdmin(env, u.email)) ? "offert" : ((u && u.plan) || "free");
/* Session d'une personne du back-office (ADMIN_EMAILS), sinon null */
async function adminSession(request, env) {
  if (!(request.headers.get("Authorization") || "").startsWith("Bearer ")) return null;
  try { const u = await auth(request, env); return isAdmin(env, u.email) ? u : null; } catch { return null; }
}

/* ---------- Connexion par lien ---------- */
async function requestLink(request, env, url, given) {
  const body = given || await readJson(request);
  const email = cleanEmail(body.email);
  if (!validEmail(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
  const since = now() - 3600 * 1000;
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?").bind(email, since).first();
  if (recent && recent.n >= MAX_LINKS_PER_HOUR) throw new HttpError(429, "Trop de demandes. Réessayez dans une heure.");
  const token = randomToken();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  await env.DB.prepare("INSERT INTO login_tokens (token_hash, email, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256(token), email, await sha256(email + ":" + code), now(), now() + LOGIN_TTL).run();
  // Ménage : liens expirés depuis plus d'un jour
  await env.DB.prepare("DELETE FROM login_tokens WHERE expires_at < ?").bind(now() - 24 * 3600 * 1000).run();
  const origin = sameOrigin(env, url);
  const join = String(body.join || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);   // invitation d'équipe en cours : elle suit le lien de l'email (autre navigateur)
  const link = `${origin}/app/?login=${encodeURIComponent(token)}${join.length >= 4 ? `&rejoindre=${join}` : ""}`;
  if (env.DEV_SHOW_LINK === "true") return json({ ok: true, devLink: link, devCode: code });
  await sendLoginEmail(env, email, link, code);
  return json({ ok: true });
}

async function sendLoginEmail(env, email, link, code) {
  if (!env.RESEND_API_KEY) throw new HttpError(503, "L'envoi d'emails n'est pas encore configuré.");
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5f2;font-family:Arial,Helvetica,sans-serif;color:#101312">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px">
    <p style="font-size:22px;font-weight:bold;margin:0 0 8px">Votre lien de connexion 🔑</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 24px">Appuyez sur le bouton pour ouvrir Recharge et retrouver vos clients. Ce lien est valable 15 minutes et ne sert qu'une fois.</p>
    <p style="margin:0 0 24px"><a href="${link}" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:999px">Ouvrir Recharge</a></p>
    <p style="font-size:15px;line-height:1.5;margin:0 0 6px">Ou tapez ce code dans l'appli :</p>
    <p style="font-size:30px;font-weight:bold;letter-spacing:6px;margin:0 0 24px">${code}</p>
    <p style="font-size:13px;color:#6b706e;line-height:1.5;margin:0">Vous n'avez rien demandé ? Ignorez simplement cet email : personne ne peut se connecter sans ce lien.</p>
  </div></body></html>`;
  const text = `Votre lien de connexion à Recharge (valable 15 minutes, une seule fois) :\n${link}\n\nOu tapez ce code dans l'appli : ${code}\n\nVous n'avez rien demandé ? Ignorez cet email.`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], subject: `${code} : votre code de connexion à Recharge`, html, text })
  });
  if (!r.ok) {
    console.error("Resend", r.status, await r.text());
    throw new HttpError(502, "L'email n'a pas pu partir. Réessayez dans un instant.");
  }
}

async function verifyLink(request, env) {
  const body = await readJson(request);
  let h, row;
  if (body.code) {
    // Connexion par code à 6 chiffres (5 essais au maximum par code)
    const email = cleanEmail(body.email), code = String(body.code).replace(/\D/g, "");
    if (!validEmail(email) || code.length !== 6) throw new HttpError(400, "Code invalide.");
    const cand = await env.DB.prepare("SELECT token_hash, code_hash, email, expires_at, used_at, attempts FROM login_tokens WHERE email = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1").bind(email, now()).first();
    if (!cand) throw new HttpError(400, "Ce code a expiré. Demandez un nouveau lien.");
    if (cand.code_hash !== await sha256(email + ":" + code)) {
      const used = cand.attempts + 1 >= 5 ? now() : null;
      await env.DB.prepare("UPDATE login_tokens SET attempts = attempts + 1, used_at = ? WHERE token_hash = ?").bind(used, cand.token_hash).run();
      throw new HttpError(400, used ? "Trop d'essais. Demandez un nouveau lien." : "Ce code n'est pas le bon. Vérifiez votre email.");
    }
    h = cand.token_hash; row = cand;
  } else {
    const token = String(body.token || "");
    if (!token || token.length > 200) throw new HttpError(400, "Lien invalide.");
    h = await sha256(token);
    row = await env.DB.prepare("SELECT email, expires_at, used_at FROM login_tokens WHERE token_hash = ?").bind(h).first();
  }
  if (!row || row.used_at) throw new HttpError(400, "Ce lien a déjà servi ou n'est pas valide. Demandez-en un nouveau.");
  if (row.expires_at < now()) throw new HttpError(400, "Ce lien a expiré (15 minutes). Demandez-en un nouveau.");
  // Lien à usage unique : on le marque d'abord (seule la première requête passe)
  const upd = await env.DB.prepare("UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL").bind(now(), h).run();
  if (!upd.meta || !upd.meta.changes) throw new HttpError(400, "Ce lien a déjà servi. Demandez-en un nouveau.");
  let user = await env.DB.prepare("SELECT id, email, plan, created_at, team_id FROM users WHERE email = ?").bind(row.email).first();   // team_id : « Mon équipe » visible dès la connexion
  let isNew = false;
  if (!user) {
    user = { id: crypto.randomUUID(), email: row.email, plan: "free", created_at: now() };
    await env.DB.prepare("INSERT INTO users (id, email, plan, created_at, last_seen_at) VALUES (?, ?, 'free', ?, ?)").bind(user.id, user.email, user.created_at, now()).run();
    isNew = true;
    await attachReferrer(env, user.id, body.ref);
  }
  return json(await openSession(env, user, isNew));
}
async function openSession(env, user, isNew) {
  const session = randomToken();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(session), user.id, now(), now() + SESSION_TTL).run();
  const b = await env.DB.prepare("SELECT rev, updated_at FROM backups WHERE user_id = ?").bind(user.id).first();
  return { session, isNew, user: publicUser(user, env), backup: b ? { rev: b.rev, updatedAt: b.updated_at } : null, analyse: await leadAnalyse(env, user.email) };
}
async function leadAnalyse(env, email) {
  try { const l = await env.DB.prepare("SELECT analyse FROM leads WHERE email = ?").bind(email).first(); return l && l.analyse ? JSON.parse(l.analyse) : null; } catch { return null; }
}
const publicUser = (u, env) => ({ email: u.email, plan: planOf(env, u), paid: isPaid(u) || isAdmin(env, u.email), billing: !!u.stripe_customer, founder: !!u.founder, team: !!u.team_id, createdAt: u.created_at ?? u.createdAt, canSync: true, payIssue: u.stripe_sub && u.pay_status ? u.pay_status : undefined, freeMax: env.REQUIRE_PAID === "true" && !isPaid(u) && !isAdmin(env, u.email) ? FREE_MAX : 0 });
/* Compte gratuit : sauvegarde jusqu'à 10 clients (au-delà, l'offre). Pas d'IA en gratuit (worker/coach.js, worker/importer.js). */
const FREE_MAX = PRICING.free.maxClients;   // lu dans public/pricing.json

async function logout(request, env) {
  const u = await auth(request, env);
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(u.tokenHash).run();
  return json({ ok: true });
}

async function me(request, env) {
  const u = await auth(request, env);
  const b = await env.DB.prepare("SELECT rev, size, updated_at FROM backups WHERE user_id = ?").bind(u.id).first();
  const analyse = await leadAnalyse(env, u.email);
  return json({ user: publicUser(u, env), backup: b ? { rev: b.rev, size: b.size, updatedAt: b.updated_at } : null, analyse });
}

/* ---------- Parrainage ----------
   Chaque compte a un code personnel. Une personne qui crée son compte avec ce code est rattachée à sa marraine
   (uniquement à la création : on ne peut pas se rattacher après coup, ni à soi-même).
   La récompense (1 mois chacune) est donnée au premier vrai paiement de l'invitée : voir billing.js. */
const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // sans 0/O ni 1/I/L, pour éviter les confusions
const cleanRef = v => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
async function attachReferrer(env, userId, ref) {
  const code = cleanRef(ref); if (code.length < 4) return;
  try {
    const r = await env.DB.prepare("SELECT id FROM users WHERE ref_code = ?").bind(code).first();
    if (r && r.id !== userId) await env.DB.prepare("UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL").bind(r.id, userId).run();
  } catch (e) { console.error("parrainage", e && e.message); }
}
/* Le code de parrainage d'un compte, créé à la première demande */
async function ensureRefCode(env, u) {
  const row = await env.DB.prepare("SELECT ref_code FROM users WHERE id = ?").bind(u.id).first();
  if (row && row.ref_code) return row.ref_code;
  const base = (u.email.split("@")[0] || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "RECH";
  for (let k = 0; k < 6; k++) {
    const cand = base + [...crypto.getRandomValues(new Uint8Array(Math.max(3, 7 - base.length)))].map(b => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
    if (!(await env.DB.prepare("SELECT 1 AS x FROM users WHERE ref_code = ?").bind(cand).first())) { await env.DB.prepare("UPDATE users SET ref_code = ? WHERE id = ? AND ref_code IS NULL").bind(cand, u.id).run(); break; }
  }
  const r = await env.DB.prepare("SELECT ref_code FROM users WHERE id = ?").bind(u.id).first(); return r && r.ref_code;
}
async function referral(request, env, url) {
  const u = await auth(request, env);
  await ensureRefCode(env, u);
  let row = await env.DB.prepare("SELECT ref_code, ref_pending FROM users WHERE id = ?").bind(u.id).first();
  let code = row && row.ref_code;
  if (!code) {
    const base = (u.email.split("@")[0] || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || "RECH";
    for (let k = 0; k < 6 && !code; k++) {
      const rnd = [...crypto.getRandomValues(new Uint8Array(Math.max(3, 7 - base.length)))].map(b => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
      const cand = base + rnd;
      const taken = await env.DB.prepare("SELECT 1 AS x FROM users WHERE ref_code = ?").bind(cand).first();
      if (!taken) { await env.DB.prepare("UPDATE users SET ref_code = ? WHERE id = ? AND ref_code IS NULL").bind(cand, u.id).run(); code = cand; }
    }
    row = await env.DB.prepare("SELECT ref_code, ref_pending FROM users WHERE id = ?").bind(u.id).first(); code = row && row.ref_code;
  }
  const inv = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN ref_rewarded_at IS NOT NULL THEN 1 ELSE 0 END) AS paid FROM users WHERE referred_by = ?").bind(u.id).first();
  const origin = env.APP_ORIGIN || url.origin;
  const yr = await env.DB.prepare("SELECT COUNT(*) AS y FROM users WHERE referred_by = ? AND ref_rewarded_at > ?").bind(u.id, Date.now() - 365 * 864e5).first().catch(() => null);
  const am = await env.DB.prepare("SELECT ambassador_at FROM users WHERE id = ?").bind(u.id).first().catch(() => null);
  let lead = null; try { const lf = await env.DB.prepare("SELECT lead_free FROM users WHERE id = ?").bind(u.id).first(); lead = { n: await directPayers(env, u.id), at: LEAD_FREE_AT, on: !!(lf && +lf.lead_free) }; } catch (e) { lead = null; }
  return json({ lead, rewards: (PRICING.referral || {}).rewards !== false, code, link: `${origin}/?r=${code}`, invited: (inv && inv.n) || 0, paid: (inv && inv.paid) || 0, pending: (row && row.ref_pending) || 0,
    cap: 3, yearMonths: Math.min(3, (yr && yr.y) || 0), ambassador: !!(am && am.ambassador_at), ambassadorAfter: 3 });
}

/* Recommandation à 25 % : lien, compteur, gains, IBAN (masqué) */
async function recInfo(request, env, url) {
  const u = await auth(request, env);
  const code = await ensureRefCode(env, u);
  const me = await env.DB.prepare("SELECT tier, founder, founder_period, plan, iban_last4, iban_name FROM users WHERE id = ?").bind(u.id).first();
  const t = TIERS[me && me.tier] || TIERS.pro, yearly = me && me.founder_period === "year";
  const myPrice = me && me.plan === "offert" ? 0 : me && me.founder && t.founderMonth ? (yearly ? Math.round(t.founderYear / 12) : t.founderMonth) : t.month;
  const sum = await recSummary(env, u);
  const origin = env.APP_ORIGIN || url.origin;
  return json({ code, link: `${origin}/?r=${code}`, rate: REC_RATE, minPayout: MIN_PAYOUT, myPrice, refPrice: TIERS.pro.month, ...sum,
    iban: me && me.iban_last4 ? { last4: me.iban_last4, name: me.iban_name || "" } : null, ibanReady: !!env.IBAN_KEY });
}
async function recIban(request, env) {
  const u = await auth(request, env), b = await readJson(request);
  const iban = ibanOk(b.iban), name = String(b.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80);
  if (!iban) throw new HttpError(400, "Cet IBAN n'est pas valable. Vérifiez-le (il commence par FR76 en France).");
  if (name.length < 2) throw new HttpError(400, "Indiquez le nom du titulaire du compte.");
  const enc = await ibanEncrypt(env, iban);
  if (!enc) throw new HttpError(503, "L'enregistrement de l'IBAN n'est pas encore activé. Réessayez bientôt.");
  await env.DB.prepare("UPDATE users SET iban_enc = ?, iban_last4 = ?, iban_name = ? WHERE id = ?").bind(enc, iban.slice(-4), name, u.id).run();
  return json({ ok: true, last4: iban.slice(-4), name });
}
/* « Je suis responsable d'équipe » : une demande au back-office (l'équipe est activée par l'admin) */
async function teamLeadRequest(request, env) {
  const u = await auth(request, env), b = await readJson(request);
  const r = await env.DB.prepare("UPDATE users SET team_request_at = ? WHERE id = ? AND (team_request_at IS NULL OR team_request_at < ?)").bind(Date.now(), u.id, Date.now() - 864e5).run();
  if (r.meta && r.meta.changes) {
    const admins = String(env.ADMIN_EMAILS || "").split(",").map(x => x.trim()).filter(Boolean);
    const msg = String(b.message || "").replace(/[<>]/g, "").slice(0, 400);
    if (env.RESEND_API_KEY && admins.length) { try { await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: admins, subject: "Recharge : une demande de responsable d'équipe", text: `${u.email} demande à devenir responsable d'équipe.${msg ? "\n\nSon message : " + msg : ""}\n\nÀ activer dans le back-office › Équipes.` }) }); } catch (e) { /* email facultatif */ } }
  }
  return json({ ok: true });
}

/* ---------- Mesure anonyme du parcours ----------
   Un compteur par jour et par étape. Aucun cookie, aucune adresse IP, aucun identifiant : on sait combien de
   personnes passent chaque étape, jamais qui. Les noms d'étapes sont limités à une liste connue. */
const EVENTS = new Set(["site_visite", "analyse_cta", "analyse_debut", "analyse_q1", "analyse_q2", "analyse_q3", "analyse_q4", "analyse_equipe", "analyse_resultat", "valeur_vue", "paywall_vu", "paywall_paiement", "paywall_plus_tard",
  "analyse_reseau", "analyse_coach", "analyse_email", "analyse_essai", "parrain_visite", "parrainage_ouvert", "parrainage_partage", "app_ouverte", "app_depuis_analyse", "onboarding_fin", "premiere_commande", "abonnement_pause", "guide_debut", "guide_fin", "guide_passe", "onboarding_prenoms", "onboarding_contacts", "premiers_clients", "premiere_relance", "compte_cree", "saisie_phrase", "playbook_vue", "playbook_ouvert", "playbook_ferme", "playbook_inscrit", "playbook_telecharge",
  "analyse_prenom", "analyse_reglage", "analyse_plan", "analyse_offre", "analyse_choix_annuel", "analyse_choix_essai", "analyse_essai_cliente", "analyse_essai_envoi", "analyse_essai_reco"]);
async function trackEvent(request, env) {
  const body = await readJson(request, 1024);
  const name = String(body.e || "");
  if (!EVENTS.has(name)) return new Response(null, { status: 204 });
  const day = new Date().toISOString().slice(0, 10);
  try {
    await env.DB.prepare("INSERT INTO events_daily (day, name, n) VALUES (?, ?, 1) ON CONFLICT(day, name) DO UPDATE SET n = n + 1").bind(day, name).run();
  } catch (e) { console.error("event", e && e.message); }
  return new Response(null, { status: 204 });
}
/* Tableau de bord du parcours : réservé à la personne qui connaît STATS_KEY (secret Cloudflare). */
async function stats(request, env) {
  const key = request.headers.get("X-Stats-Key") || "";
  if (!(await adminSession(request, env)) && (!env.STATS_KEY || key.length < 8 || !sameKey(key, env.STATS_KEY))) throw new HttpError(404, "Introuvable.");
  const since = new Date(now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const r = await env.DB.prepare("SELECT day, name, n FROM events_daily WHERE day >= ? ORDER BY day").bind(since).all();
  const leads = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(news) AS news FROM leads").first();
  const users = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
  let prospects = { n: 0, marketing: 0 }; try { prospects = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(marketing) AS marketing FROM prospects").first() || prospects; } catch { /* table absente */ }
  return json({ since, events: r.results || [], leads: leads || { n: 0, news: 0 }, users: users ? users.n : 0, prospects });
}

/* ---------- Analyse gratuite : sauvegarde avec l'email ----------
   La personne garde ses résultats et reçoit son lien d'accès. On ne stocke que ses réponses aux questions. */
async function saveLead(request, env, url) {
  const body = await readJson(request, 8 * 1024);
  const email = cleanEmail(body.email);
  if (!validEmail(email)) throw new HttpError(400, "Cette adresse email ne semble pas valide.");
  const a = body.analyse && typeof body.analyse === "object" ? body.analyse : {};
  const keep = {};
  for (const k of ["clients", "cat", "catLabel", "dorm", "pains", "renouv", "panier", "duree", "semaine", "valClient", "revenus", "reveilAn", "nouveaux", "resAn", "totalAn", "prio", "fois", "at"]) if (a[k] !== undefined) keep[k] = typeof a[k] === "number" ? a[k] : Array.isArray(a[k]) ? a[k].slice(0, 8).map(x => String(x).slice(0, 30)) : String(a[k]).slice(0, 40);
  await env.DB.prepare("INSERT INTO leads (email, analyse, news, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET analyse = excluded.analyse, news = MAX(news, excluded.news), updated_at = excluded.updated_at")
    .bind(email, JSON.stringify(keep), body.news ? 1 : 0, now(), now()).run();
  return requestLink(request, env, url, { email });
}

/* ---------- Sauvegarde ---------- */
async function getData(request, env) {
  const u = await auth(request, env);
  const b = await env.DB.prepare("SELECT data, rev, updated_at FROM backups WHERE user_id = ?").bind(u.id).first();
  if (!b) return json({ data: null, rev: 0 });
  const bytes = b.data instanceof ArrayBuffer ? new Uint8Array(b.data) : new Uint8Array(b.data);
  return json({ data: JSON.parse(await gunzip(bytes)), rev: b.rev, updatedAt: b.updated_at });
}

async function putData(request, env) {
  const u = await auth(request, env);
  const body = await readJson(request, MAX_BACKUP + 2048);
  const data = body.data;
  if (!data || typeof data !== "object" || !Array.isArray(data.clients) || !Array.isArray(data.sales)) throw new HttpError(400, "Sauvegarde invalide.");
  if (env.REQUIRE_PAID === "true" && !isPaid(u) && !isAdmin(env, u.email) && data.clients.filter(c => c && !c.example).length > FREE_MAX)
    throw new HttpError(402, `Le compte gratuit sauvegarde jusqu'à ${FREE_MAX} clients. Passez au Pro pour tout sauvegarder.`);
  const baseRev = Number.isInteger(body.baseRev) ? body.baseRev : -1;
  const cur = await env.DB.prepare("SELECT rev FROM backups WHERE user_id = ?").bind(u.id).first();
  // Un autre téléphone a sauvegardé entre-temps : on ne l'écrase pas sans le demander
  if (cur && baseRev !== cur.rev && !body.force) return json({ conflict: true, rev: cur.rev }, 409);
  const text = JSON.stringify(data);
  if (text.length > MAX_BACKUP) throw new HttpError(413, "Vos données dépassent 4 Mo. Contactez-nous.");
  const gz = await gzip(text), rev = (cur ? cur.rev : 0) + 1, device = String(body.device || "").slice(0, 60);
  await env.DB.prepare(
    "INSERT INTO backups (user_id, data, size, rev, device, updated_at) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, size = excluded.size, rev = excluded.rev, device = excluded.device, updated_at = excluded.updated_at"
  ).bind(u.id, gz, text.length, rev, device, now()).run();
  return json({ ok: true, rev, updatedAt: now() });
}

/* ---------- Supprimer le compte et toutes les données ---------- */
async function deleteAccount(request, env, url) {
  const u = await auth(request, env);
  const body = await readJson(request);
  if (String(body.confirm || "").trim().toUpperCase() !== "SUPPRIMER") throw new HttpError(400, "Tapez SUPPRIMER pour confirmer.");
  let handed = 0;
  // Choix de la personne : confier ses clients à sa ou son responsable d'équipe (jamais automatique, jamais à Recharge)
  if (body.handover === "leader") {
    if (body.consent !== true) throw new HttpError(400, "Confirmez que vous confiez vos clients à votre responsable d'équipe.");
    const t = u.team_id ? await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(u.team_id).first() : null;
    if (!t || !t.owner_id || t.owner_id === u.id) throw new HttpError(400, "Vous n'avez pas de responsable d'équipe sur Recharge.");
    const b = await env.DB.prepare("SELECT data FROM backups WHERE user_id = ?").bind(u.id).first();
    if (b) {
      const d = JSON.parse(await gunzip(b.data instanceof ArrayBuffer ? new Uint8Array(b.data) : new Uint8Array(b.data)));
      const real = x => x && !x.example;
      const clients = (d.clients || []).filter(real), ids = new Set(clients.map(c => c.id));
      const pack = { clients, sales: (d.sales || []).filter(s => real(s) && ids.has(s.clientId)), prospects: (d.prospects || []).filter(real) };
      handed = clients.length + pack.prospects.length;
      if (handed) {
        const label = String(body.fromName || "").trim().slice(0, 40) || u.email.split("@")[0];
        await env.DB.prepare("INSERT INTO handovers (id, to_user, from_label, data, clients, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), t.owner_id, label, await gzip(JSON.stringify(pack)), clients.length, now(), now() + 90 * 864e5).run();
        const lead = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(t.owner_id).first();
        if (lead && env.RESEND_API_KEY) {
          try {
            const origin = sameOrigin(env, url), n = clients.length;
            const text = `Bonjour,\n\n${label} arrête Recharge et vous confie le suivi de ${n} client${n > 1 ? "s" : ""}${pack.prospects.length ? ` et ${pack.prospects.length} prospect${pack.prospects.length > 1 ? "s" : ""}` : ""}.\nIls apparaîtront dans votre Recharge à votre prochaine ouverture de l'appli, avec la mention « Repris de ${label} ».\n\n${origin}/app/\n\nCette reprise reste disponible 90 jours.\n\nL'équipe Recharge`;
            const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
              body: JSON.stringify({ from: env.EMAIL_FROM, to: [lead.email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: `${label} vous confie ses clients`, text, html: text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>") }) });
            if (!r.ok) console.error("reprise : Resend", r.status);
          } catch (e) { console.error("reprise", e && e.message); }
        }
      }
    }
  }
  await deleteUserData(env, u);
  return json({ ok: true, handed });
}
/* Reprise des clients confiés par une personne de l'équipe qui a fermé son compte */
async function handoverList(request, env) {
  const u = await auth(request, env);
  await env.DB.prepare("DELETE FROM handovers WHERE expires_at < ?").bind(now()).run();
  const rows = await env.DB.prepare("SELECT id, from_label, data FROM handovers WHERE to_user = ? ORDER BY created_at").bind(u.id).all();
  const list = [];
  for (const r of rows.results || []) list.push({ id: r.id, from: r.from_label, data: JSON.parse(await gunzip(r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : new Uint8Array(r.data))) });
  return json({ handovers: list });
}
async function handoverAck(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  await env.DB.prepare("DELETE FROM handovers WHERE id = ? AND to_user = ?").bind(String(body.id || ""), u.id).run();
  return json({ ok: true });
}
/* Efface un compte et toutes ses données (utilisé aussi par le back-office) */
async function deleteUserData(env, u) {
  await cancelSub(env, u);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM backups WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM handovers WHERE to_user = ?").bind(u.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
    env.DB.prepare("DELETE FROM login_tokens WHERE email = ?").bind(u.email),
    env.DB.prepare("DELETE FROM leads WHERE email = ?").bind(u.email),
    env.DB.prepare("DELETE FROM prospects WHERE email = ?").bind(u.email),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(u.id)
  ]);
}

/* ---------- Abonnement (Stripe) ---------- */
async function optionalUser(request, env) {
  if (!(request.headers.get("Authorization") || "").startsWith("Bearer ")) return null;
  try { return await auth(request, env); } catch { return null; }
}
async function billingCheckout(request, env, url) {
  const body = await readJson(request);
  const u = await optionalUser(request, env);
  if (u && isPaid(u)) throw new HttpError(400, "Votre abonnement est déjà actif.");
  // Parrainage : 1 mois de plus d'essai pour une invitée, et les mois gagnés par une marraine qui s'abonne
  let refMonths = 0, invited = false;
  if (u && !u.stripe_sub) {
    try { const r = await env.DB.prepare("SELECT referred_by, ref_pending FROM users WHERE id = ?").bind(u.id).first(); invited = !!(r && r.referred_by); refMonths = Math.min(23, (r && r.ref_pending) || 0); } catch { /* colonnes absentes : pas de parrainage */ }
  }
  const tier = TIERS[body.tier] ? body.tier : "pro";
  let special = null;   // prix spécial de l'équipe rejointe (back-office), à la place du prix fondateur
  let teamName = String(body.teamName || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
  const teamCode = String(body.teamCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  if (tier === "equipe" && teamCode) {
    // Un filleul paie sa part pour rejoindre une équipe existante
    let t = await env.DB.prepare("SELECT id, name, owner_id, price_month, price_year, merged_into FROM teams WHERE code = ?").bind(teamCode).first();
    if (!t) throw new HttpError(404, "Ce code d'équipe n'existe pas. Vérifiez-le avec votre tête de réseau.");
    if (t.merged_into) t = (await env.DB.prepare("SELECT id, name, owner_id, price_month, price_year FROM teams WHERE id = ?").bind(t.merged_into).first()) || t;   // équipe rattachée : on rejoint le réseau parent
    if (t.price_month || t.price_year) special = { month: t.price_month || null, year: t.price_year || null };
    if (u && u.team_id && u.team_id !== t.id) throw new HttpError(409, "Vous faites déjà partie d'une autre équipe.");
    if (u && t.owner_id === u.id) throw new HttpError(400, "C'est votre propre équipe : partagez ce code avec vos filleuls.");
    teamName = t.name;
  } else if (tier === "equipe" && !(TEAM_SELF_CREATE && teamName.length >= 2)) throw new HttpError(400, "Donnez un nom à votre équipe, ou rejoignez celle de votre responsable avec son lien.");
  // Code privé (back-office) : prix réservé, offre Pro seule ; le prix d'équipe passe avant
  let privCode = "";
  if (body.code) {
    const pc = await privateCode(env, body.code);
    if (!pc) throw new HttpError(404, "Ce code n'est pas valable.");
    if (u && await codeAlreadyUsed(env, u.id)) throw new HttpError(400, "Ce code n'est valable que pour un premier abonnement. Vous pouvez vous réabonner au prix normal.");
    if (pc.team_id) {   // code rattaché à une équipe : la personne rejoint cette équipe, au prix du code
      const tc = await env.DB.prepare("SELECT code FROM teams WHERE id = ?").bind(pc.team_id).first();
      if (!tc || tier !== "equipe" || teamCode !== tc.code) throw new HttpError(400, "Ce code est réservé à une équipe : rouvrez le lien reçu.");
    }   // sans équipe : le prix bêta vaut pour le Pro comme pour une équipe, il remplace tout autre prix (jamais cumulé)
    const period = body.period === "year" ? "year" : "month";
    if (!pc["price_" + period]) throw new HttpError(400, period === "year" ? "Ce code est valable pour le paiement au mois." : "Ce code est valable pour le paiement à l'année.");
    special = { month: pc.price_month || null, year: pc.price_year || null }; privCode = pc.code;
  }
  if (u && u.team_id && tier !== "equipe") throw new HttpError(400, "Vous faites partie d'une équipe : choisissez l'offre Équipe pour payer votre part.");
  if (!special && (tier === "pro" || tier === "equipe")) { try { special = await netPriceFor(env, u, body.ref); } catch (e) { special = null; } }   // prix du réseau : Pro ou Équipe, même prix
  // Prix fondateur : Essentiel et Pro = 100 premières personnes (places communes) ; Équipe = membres des 20 premières équipes (teams.founder). Jusqu'au 31 janvier inclus.
  let founder = false;
  if (!special && founderDateOk()) {
    if (tier === "pro" || tier === "essentiel") founder = (await founderLeft(env)) > 0;   // 19/12 : Essentiel a aussi son prix fondateur (mêmes 100 places que le Pro)
    else if (tier === "equipe" && !teamCode && teamName && TEAM_SELF_CREATE) { const tl = await env.DB.prepare("SELECT COUNT(*) AS n FROM teams WHERE founder = 1").first().catch(() => null); founder = ((tl && tl.n) || 0) < (PRICING.founder.teamSlots || 0); }   // 17/12 : nouvelle équipe créée au paiement = équipe fondatrice tant qu'il reste des places (createTeam la marque founder)
    else if (tier === "equipe" && teamCode) { const tf = await env.DB.prepare("SELECT t2.founder AS f FROM teams t LEFT JOIN teams t2 ON t2.id = COALESCE(t.merged_into, t.id) WHERE t.code = ?").bind(teamCode).first().catch(() => null); founder = !!(tf && tf.f); }
  }
  // Version des CGV/CGU acceptée (case cochée dans l'appli juste avant le paiement), gardée comme preuve dans Stripe
  const cgv = String(body.cgv || "").replace(/[^0-9a-z.-]/gi, "").slice(0, 20);
  /* Invitée qui s'abonne sans compte (parcours « Créer un compte ») : son code d'invitation voyage avec le paiement,
     elle a son mois offert, et sa marraine est rattachée à la création du compte (billingConfirm). */
  let refCode = "";
  if (!u && cleanRef(body.ref).length >= 4) {
    try { const r = await env.DB.prepare("SELECT id FROM users WHERE ref_code = ?").bind(cleanRef(body.ref)).first(); if (r) { refCode = cleanRef(body.ref); invited = true; } } catch { /* pas de parrainage */ }
  }
  if (!u && tier === "equipe" && teamCode) invited = true;   // nouveau membre d'une équipe : 1 mois offert aussi (sa marraine est rattachée à la création du compte)
  let ambassador = false;   // Ambassadrice (3 filleules abonnées) : prix fondateur, sans limite de durée
  if (u && !special) { try { const r = await env.DB.prepare("SELECT ambassador_at FROM users WHERE id = ?").bind(u.id).first(); ambassador = !!(r && r.ambassador_at); } catch { /* colonne absente */ } }
  // Offre de bienvenue (16/12) : jeton signé valable 30 minutes, Pro au mois seulement, sans essai ni autre réduction
  let exit = false;
  if (body.exit) {
    if (!EXIT || !(await exitCheck(env, body.exit, u))) throw new HttpError(410, "L'offre de bienvenue a expiré. Vous pouvez choisir votre offre au prix affiché.");
    if (tier !== "pro" || body.period === "year" || special) throw new HttpError(400, "L'offre de bienvenue vaut pour le Pro au mois.");
    exit = true; founder = false;
  }
  const trialDays = exit || body.noTrial ? 0 : trialFor(await saleSettings(env), u, special);
  const offer = { tier, period: body.period === "year" ? "year" : "month", teamName, teamCode: tier === "equipe" ? teamCode : "", founder: founder && !ambassador && !exit, founderToo: ambassador && (founder || !!(u && u.founder)), ambassador, cgv, refCode, special, privateCode: privCode,
    addons: Array.isArray(body.addons) ? body.addons.map(String).slice(0, 4) : [], exit, trialDays };   // options cochées : prix relus côté serveur (billing.js ADDONS)
  return json({ url: await checkout(env, sameOrigin(env, url), offer, u, { invited, refMonths }) });
}
/* Fin des jours offerts tout de suite (16/12) : la personne choisit de commencer son abonnement maintenant (Pépite sans limite) */
async function billingStartNow(request, env) {
  const u = await auth(request, env);
  const r = await env.DB.prepare("SELECT stripe_sub, trial_end FROM users WHERE id = ?").bind(u.id).first();
  if (!r || !r.stripe_sub) throw new HttpError(400, "Aucun abonnement en cours.");
  if (!(r.trial_end && r.trial_end > Date.now())) return json({ ok: true, already: true });
  await stripeApi(env, "POST", `subscriptions/${r.stripe_sub}`, { trial_end: "now", proration_behavior: "none" });
  await env.DB.prepare("UPDATE users SET trial_end = NULL WHERE id = ?").bind(u.id).run();
  return json({ ok: true });
}
/* Prix fondateur : les 100 premiers comptes abonnés (pricing.json), jusqu’au 31/01/2027 (un abonnement arrêté libère la place) */
/* Code privé déjà utilisé par cette personne ? (colonne code_used, ou un ancien abonnement Stripe pris avec un code) */
async function codeAlreadyUsed(env, userId) {
  const r = await env.DB.prepare("SELECT code_used, stripe_customer FROM users WHERE id = ?").bind(userId).first().catch(() => null);
  if (!r) return false;
  if (r.code_used) return true;
  if (!r.stripe_customer || !env.STRIPE_SECRET_KEY) return false;
  try { const l = await stripeApi(env, "GET", "subscriptions", { customer: r.stripe_customer, status: "all", limit: 30 });
    return (l.data || []).some(x => x.metadata && x.metadata.private_code); } catch { return false; }
}
async function privateCode(env, raw) {
  const code = String(raw || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
  if (code.length < 3) return null;
  try { return await env.DB.prepare("SELECT code, price_month, price_year, team_id, under_id FROM private_codes WHERE code = ? AND active = 1 AND (max_uses IS NULL OR uses < max_uses)").bind(code).first(); } catch { return null; }
}
async function founderLeft(env) {
  try { const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE founder = 1 AND plan != 'free' AND COALESCE(tier, '') != 'equipe'").first(); return Math.max(0, FOUNDER_SLOTS - ((r && r.n) || 0)); }
  catch { return 0; }
}
/* Prix du réseau (back-office) : vaut pour tout le réseau (équipes rattachées comprises), en Pro comme en Équipe,
   et pour les personnes recommandées par quelqu'un du réseau (lien ?r=, marraine, bénéficiaire de la recommandation). */
async function teamNetPrice(env, teamId) {
  if (!teamId) return null;
  let t = await env.DB.prepare("SELECT price_month, price_year, merged_into FROM teams WHERE id = ?").bind(teamId).first().catch(() => null);
  for (let i = 0; t && t.merged_into && i < 5; i++) t = await env.DB.prepare("SELECT price_month, price_year, merged_into FROM teams WHERE id = ?").bind(t.merged_into).first().catch(() => null);
  return t && (t.price_month || t.price_year) ? { month: t.price_month || null, year: t.price_year || null } : null;
}
async function netPriceFor(env, u, ref) {
  if (u && u.team_id) return teamNetPrice(env, u.team_id);
  const ids = [];
  if (cleanRef(ref).length >= 4) { const r = await env.DB.prepare("SELECT id FROM users WHERE ref_code = ?").bind(cleanRef(ref)).first().catch(() => null); if (r) ids.push(r.id); }
  if (u) { const r = await env.DB.prepare("SELECT referred_by, rec_by FROM users WHERE id = ?").bind(u.id).first().catch(() => null); if (r) ids.push(r.referred_by, r.rec_by); }
  for (const id of ids.filter(Boolean)) { const x = await env.DB.prepare("SELECT team_id FROM users WHERE id = ?").bind(id).first().catch(() => null); const sp = x && await teamNetPrice(env, x.team_id); if (sp) return sp; }
  return null;
}
async function offers(request, env, url) {
  const u = await optionalUser(request, env);
  let net = null; try { net = await netPriceFor(env, u, url.searchParams.get("r")); } catch (e) { net = null; }
  const left = await founderLeft(env);
  const tl = await env.DB.prepare("SELECT COUNT(*) AS n FROM teams WHERE founder = 1").first().catch(() => null), teamSlots = PRICING.founder.teamSlots || 0;
  const ss = await saleSettings(env);
  const trial = trialFor(ss, u, net);
  const exitAt = u ? ((await env.DB.prepare("SELECT exit_at FROM users WHERE id = ?").bind(u.id).first().catch(() => null)) || {}).exit_at : 0;
  const exit = ss.exit_on && EXIT && !net && !(u && (isPaid(u) || u.stripe_sub || u.team_id)) && !(exitAt && Date.now() - exitAt < (EXIT.everyDays || 7) * 864e5) ? { month: EXIT.month, minutes: EXIT.minutes || 30, months: EXIT.months || 12 } : null;
  return json({ teamFounderLeft: Math.max(0, teamSlots - ((tl && tl.n) || 0)), teamFounderTotal: teamSlots, founderLeft: left, founderTotal: FOUNDER_SLOTS, founderOpen: left > 0 && founderDateOk(), founderUntil: PRICING.founder.until, tiers: TIERS, extraSeat: EXTRA_SEAT, billing: !!env.STRIPE_SECRET_KEY, net, trial, exit, coachTrial: trial ? (await coachSettings(env)).coach_trial : 0 });
}
/* ---------- Jours offerts et offre de bienvenue (16/12) ----------
   Jours offerts : réglés au back-office (app_settings trial_days, défaut pricing.json trialDays), carte bancaire demandée.
   Jamais pour un prix réservé (réseau, code privé), ni pour une personne qui a déjà eu un abonnement.
   Offre de bienvenue : quand on quitte l'écran des offres sans payer, Pro au mois à pricing.json exitOffer.month,
   valable 30 minutes (jeton signé côté serveur), puis plus proposée pendant 7 jours (users.exit_at). */
async function saleSettings(env) {
  const out = { trial_days: PRICING.trialDays || 0, exit_on: EXIT && EXIT.enabled !== false ? 1 : 0 };
  try { for (const r of ((await env.DB.prepare("SELECT k, v FROM app_settings WHERE k IN ('trial_days','exit_on')").all()).results || [])) out[r.k] = Math.max(0, Math.round(+r.v || 0)); } catch { /* table absente : défauts */ }
  out.trial_days = Math.min(60, out.trial_days); out.exit_on = out.exit_on ? 1 : 0;
  return out;
}
const trialFor = (ss, u, special) => special || (u && (u.stripe_sub || u.stripe_customer)) ? 0 : ss.trial_days;
async function exitKey(env) { return crypto.subtle.importKey("raw", new TextEncoder().encode("recharge-bienvenue|" + (env.STRIPE_SECRET_KEY || "dev")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); }
async function exitSig(env, msg) { const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await exitKey(env), new TextEncoder().encode(msg))); return btoa(String.fromCharCode(...mac)).replace(/[+/=]/g, c => ({ "+": "-", "/": "_", "=": "" }[c])); }
async function exitCheck(env, token, u) {
  const [uid, exp, sig] = String(token || "").split(".");
  if (!uid || !exp || !sig || +exp < Date.now() || sig !== await exitSig(env, uid + "." + exp)) return false;
  return uid === "0" || !!(u && String(u.id) === uid);
}
async function exitStart(request, env) {
  const u = await optionalUser(request, env);
  const ss = await saleSettings(env);
  if (!ss.exit_on || !EXIT) throw new HttpError(404, "Pas d'offre pour le moment.");
  if (u && (isPaid(u) || u.stripe_sub || u.team_id)) throw new HttpError(409, "Pas d'offre pour le moment.");
  if (u) {
    const r = await env.DB.prepare("SELECT exit_at FROM users WHERE id = ?").bind(u.id).first().catch(() => null);
    if (r && r.exit_at && Date.now() - r.exit_at < (EXIT.everyDays || 7) * 864e5) throw new HttpError(409, "Pas d'offre pour le moment.");
    await env.DB.prepare("UPDATE users SET exit_at = ? WHERE id = ?").bind(Date.now(), u.id).run().catch(() => null);
  }
  const until = Date.now() + (EXIT.minutes || 30) * 60000, uid = u ? String(u.id) : "0";
  return json({ token: `${uid}.${until}.${await exitSig(env, uid + "." + until)}`, until, month: EXIT.month, normal: TIERS.pro.month, months: EXIT.months || 12 });
}
/* ---------- Équipe ----------
   La tête de réseau crée l'équipe (son nom) en payant sa part, et reçoit un code à partager.
   Chaque filleul paie sa propre part en entrant ce code : Recharge le rattache à l'équipe.
   L'offre est prévue à partir de 5 personnes : en dessous, la tête de réseau voit combien il en manque (personne n'est bloqué). */
const TEAM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const teamCode = () => { const b = crypto.getRandomValues(new Uint8Array(8)); return Array.from(b, x => TEAM_ALPHABET[x % TEAM_ALPHABET.length]).join(""); };
/* Équipe + parrainage, cumulés : la personne qui rejoint une équipe est rattachée à sa tête de réseau comme filleule
   (si elle n'avait pas déjà une marraine). Au premier vrai paiement de sa part, la tête de réseau gagne 1 mois (au mérite, sans plafond : billing.js).
   Le membre garde le prix Équipe, sans mois offert en plus. */
async function attachTeamOwner(env, userId, teamId) {
  try {
    const t = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(teamId).first();
    if (t && t.owner_id && t.owner_id !== userId) await env.DB.prepare("UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL").bind(t.owner_id, userId).run();
  } catch (e) { console.error("équipe/parrainage", e && e.message); }
}
async function createTeam(env, ownerId, name) {
  const ex = await env.DB.prepare("SELECT id FROM teams WHERE owner_id = ?").bind(ownerId).first();
  if (ex) { await env.DB.prepare("UPDATE teams SET seats = ?, name = COALESCE(NULLIF(?, ''), name) WHERE id = ?").bind(MAX_SEATS, name, ex.id).run(); return ex.id; }
  const id = crypto.randomUUID();
  await env.DB.batch([
    // Prix fondateur Équipe : les 20 premières équipes créées jusqu'au 31 janvier (pricing.json founder.teamSlots)
    env.DB.prepare("INSERT INTO teams (id, name, owner_id, seats, code, created_at, founder) VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 1 AND (SELECT COUNT(*) FROM teams WHERE founder = 1) < ? THEN 1 ELSE 0 END)").bind(id, name || "Mon équipe", ownerId, MAX_SEATS, teamCode(), now(), founderDateOk() ? 1 : 0, PRICING.founder.teamSlots || 0),
    env.DB.prepare("UPDATE users SET team_id = ? WHERE id = ?").bind(id, ownerId)
  ]);
  return id;
}
const day0 = ms => new Date(ms).toISOString().slice(0, 10);
async function teamInfo(request, env, url) {
  const u = await auth(request, env);
  if (!u.team_id) return json({ team: null });
  const t = await env.DB.prepare("SELECT id, name, owner_id, code FROM teams WHERE id = ?").bind(u.team_id).first();
  if (!t) return json({ team: null });
  const owner = t.owner_id === u.id, min = TIERS.equipe.minSeats;
  const members = await env.DB.prepare("SELECT id, email, plan, created_at, last_seen_at, trial_end, referred_by, team_share, group_name, display_name, spot_token, spot_info, arrival_ok FROM users WHERE team_id = ? ORDER BY created_at").bind(t.id).all();
  const T = Date.now();
  const list = (members.results || []).map(x => ({ email: x.email, me: x.id === u.id, owner: x.id === t.owner_id, active: x.plan === "equipe",
    paid: isPaid(x), trial: !!(x.trial_end && x.trial_end > T), week: !!(x.last_seen_at && T - x.last_seen_at < 7 * 864e5), seen: x.last_seen_at || undefined, byMe: x.referred_by === u.id, joined: x.created_at, group: x.group_name || undefined,
    name: x.display_name || undefined, spot: x.plan === "attente" || undefined, manual: x.plan === "attente" && x.spot_info ? (() => { try { return JSON.parse(x.spot_info); } catch (e) { return undefined; } })() : undefined }));
  /* Sous-équipe : les membres venus par mon lien personnel, et ceux qu'ils ont fait venir à leur tour (dans la même équipe) */
  const rows0 = members.results || [], byId = new Map(rows0.map(x => [x.id, x]));
  const under = (x, lead) => { for (let p = x.referred_by, n = 0; p && n < 50; p = (byId.get(p) || {}).referred_by, n++) if (p === lead) return true; return false; };
  const datas = [];
  const stats = async i => { const x = rows0[i]; if (list[i].stats) return; /* Dans une équipe, les chiffres d'activité (des totaux) sont visibles par les responsables au-dessus : c'est la règle des conditions d'utilisation. Jamais les clients. */
    const b = await env.DB.prepare("SELECT data FROM backups WHERE user_id = ?").bind(x.id).first();
    let data = null; if (b && b.data) { try { data = JSON.parse(await gunzip(new Uint8Array(b.data))); } catch (e) { data = null; } }
    datas[i] = data; list[i].stats = memberStats(data, T); };
  for (let i = 0; i < rows0.length && i < 300; i++) await stats(i);
  const origin0 = env.APP_ORIGIN || url.origin;   // le lien d'une place en attente : seulement pour qui la gère (la tête de réseau, ou une personne au-dessus)
  rows0.forEach((x, i) => { if (x.plan === "attente" && x.spot_token && (owner || under(x, u.id))) list[i].spotLink = `${origin0}/app/?place=${x.spot_token}`; });
  rows0.forEach((x, i) => { const l = byId.get(x.referred_by); if (l) list[i].up = l.email; if (l && l.id !== t.owner_id) list[i].lead = l.group_name || l.email; });   // up : la personne du dessus (arbre sans limite de niveaux)
  // Vue araignée : chaque membre appartient au groupe de la personne placée directement sous la tête de réseau
  rows0.forEach((x, i) => { if (x.id === t.owner_id) return; let c = x;
    for (let n = 0; n < 50; n++) { const pa = byId.get(c.referred_by); if (!pa || pa.id === t.owner_id) break; c = pa; }
    list[i].top = c.email; list[i].topName = c.group_name || c.email.split("@")[0]; });   // pour la tête de réseau : qui est dans quel groupe
  let sub;
  if (!owner) {
    const idx = rows0.map((x, i) => under(x, u.id) ? i : -1).filter(i => i >= 0);
    if (idx.length) { const me = rows0.findIndex(x => x.id === u.id); for (const i of [me, ...idx]) if (i >= 0) await stats(i); sub = [me, ...idx].filter(i => i >= 0).map(i => list[i]); }
  }
  // Tableau de bord du chef de réseau : réservé au propriétaire de l'équipe
  let kpi;
  if (owner) {
    const m30 = T - 30 * 864e5, rew = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND ref_rewarded_at IS NOT NULL").bind(u.id).first();
    kpi = { members: list.filter(x => !x.spot).length, active: list.filter(x => x.active).length, trial: list.filter(x => x.trial).length, week: list.filter(x => x.week).length,
      new30: list.filter(x => x.joined && x.joined > m30).length, byMe: list.filter(x => x.byMe).length, months: (rew && rew.n) || 0 };
    // Chiffres commerciaux : calculés à la volée depuis la sauvegarde de chaque membre qui a donné son accord (rien de plus n'est stocké)
    for (let i = 0; i < rows0.length; i++) await stats(i);
  }
  const paying = list.filter(x => x.active).length;
  /* Podium de la semaine : plans du jour terminés puis actions de prospection (jamais le chiffre d'affaires) */
  const scope = owner ? list : (sub || list.filter(x => x.me));   // anti-crossline : on ne se compare qu'à sa propre lignée
  const ranked = scope.filter(x => x.stats && !x.spot).map(x => ({ name: x.group && !x.owner ? x.group : x.email.split("@")[0], plans: x.stats.full7, dev: x.stats.dev7, me: x.me }))
    .sort((a, b) => b.plans - a.plans || b.dev - a.dev);
  const myRank = ranked.findIndex(x => x.me) + 1;
  const podium = ranked.slice(0, 5).map(x => ({ name: x.name, plans: x.plans, dev: x.dev, me: x.me || undefined }));
  let challenge = null;
  const tc = await env.DB.prepare("SELECT challenge FROM teams WHERE id = ?").bind(t.id).first();
  if (tc && tc.challenge) { try { const ch = JSON.parse(tc.challenge), inScope = new Set(scope.filter(x => !x.spot)), vals = rows0.map((x, i) => inScope.has(list[i]) ? chalValue(datas[i], ch, T) : null).filter(v => v !== null);   // la progression de sa propre lignée seulement
    const n = vals.length || 1, done = vals.filter(v => v >= ch.target).length, me = chalValue(datas[rows0.findIndex(x => x.id === u.id)], ch, T);
    challenge = { ...ch, n, done, pct: Math.round(100 * vals.reduce((a, v) => a + Math.min(v, ch.target), 0) / (ch.target * n)), mine: me, over: day0(T) > ch.end };
  } catch (e) { challenge = null; } }
  /* Défis et challenges : ceux lancés par moi ou par une personne au-dessus de moi. Chacun reste dans la lignée de qui l'a lancé (jamais de crossline). */
  const challenges = [];
  if (challenge) challenges.push({ id: "legacy", mode: "defi", by: t.owner_id === u.id ? "vous" : "la tête de réseau", ...challenge, mine: owner, me: challenge.mine });
  try {
    const anc = new Set([u.id, t.owner_id]); for (let p = (rows0.find(x => x.id === u.id) || {}).referred_by, n = 0; p && n < 50; p = (byId.get(p) || {}).referred_by, n++) anc.add(p);
    const chs = (await env.DB.prepare("SELECT * FROM challenges WHERE team_id = ? AND stopped = 0 AND end_day >= ? ORDER BY created_at DESC LIMIT 20").bind(t.id, day0(T - 3 * 864e5)).all()).results || [];
    const meI = rows0.findIndex(x => x.id === u.id), pname = i => rows0[i].email.split("@")[0];
    for (const c of chs) {
      if (!anc.has(c.by_user)) continue;
      const ch = { kind: c.kind, start: c.start, end: c.end_day, target: c.target }, launcher = byId.get(c.by_user);
      const idx = rows0.map((x, i) => i).filter(i => rows0[i].plan !== "attente" && (c.by_user === t.owner_id || rows0[i].id === c.by_user || under(rows0[i], c.by_user)));
      const val = new Map(idx.map(i => [i, chalValue(datas[i], ch, T)])), full = c.by_user === u.id || owner;
      const o = { id: c.id, mode: c.mode, kind: c.kind, target: c.target, days: c.days, start: c.start, end: c.end_day, prize: c.prize || undefined, over: day0(T) > c.end_day,
        by: c.by_user === u.id ? "vous" : c.by_user === t.owner_id ? "la tête de réseau" : launcher ? (launcher.group_name || launcher.email.split("@")[0]) : "", mine: c.by_user === u.id || owner, me: val.get(meI) || 0, n: idx.length };
      if (c.mode === "defi") { const v = [...val.values()]; o.done = v.filter(x => x >= c.target).length; o.pct = Math.round(100 * v.reduce((a, x) => a + Math.min(x, c.target), 0) / (c.target * (v.length || 1))); }
      else if (c.mode === "challenge") { const R = idx.map(i => ({ i, v: val.get(i) })).sort((a, b) => b.v - a.v);
        o.myRank = val.has(meI) ? 1 + R.filter(r => r.v > val.get(meI)).length : undefined;   // ex aequo : même place o.top = R.length ? R[0].v : 0;
        if (full) o.rows = R.slice(0, 10).map(r => ({ name: pname(r.i), v: r.v, me: r.i === meI || undefined })); }
      else { const kidsI = rows0.map((x, i) => i).filter(i => rows0[i].referred_by === c.by_user && val.has(i));
        const G = kidsI.map(k => { const mem = idx.filter(i => i === k || under(rows0[i], rows0[k].id)); const tot = mem.reduce((a, i) => a + val.get(i), 0);
          return { k, name: rows0[k].group_name || pname(k), n: mem.length, avg: Math.round(10 * tot / mem.length) / 10, has: mem.includes(meI) }; }).sort((a, b) => b.avg - a.avg);
        const mine = G.findIndex(g => g.has); if (mine >= 0) o.myTeam = { name: G[mine].name, avg: G[mine].avg, rank: 1 + G.filter(g => g.avg > G[mine].avg).length, of: G.length };
        if (full) o.rows = G.map(g => ({ name: g.name, n: g.n, avg: g.avg })); }
      challenges.push(o);
    }
  } catch (e) { console.error("challenges", e && e.message); }
  const meRow = rows0.find(x => x.id === u.id) || {}, upRow = byId.get(meRow.referred_by);
  /* Ma lignée : les personnes au-dessus de moi jusqu'à la tête de réseau (les noms seulement, jamais les branches à côté) */
  const pName = x => x.display_name || x.group_name || x.email.split("@")[0];
  const lineage = []; for (let c = upRow, n = 0; c && n < 50; c = byId.get(c.referred_by), n++) lineage.unshift({ name: pName(c), spot: c.plan === "attente" || undefined, owner: c.id === t.owner_id || undefined, group: c.group_name || undefined });
  let requests = [], myRequest = null;
  try {
    requests = ((await env.DB.prepare("SELECT id, from_user, note, created_at FROM place_requests WHERE team_id = ? AND status = 'open' AND (to_user = ? OR ?)").bind(t.id, u.id, owner ? 1 : 0).all()).results || [])
      .map(r => { const f = byId.get(r.from_user); return f ? { id: r.id, email: f.email, name: pName(f), note: r.note, at: r.created_at } : null; }).filter(Boolean);
    const mr = await env.DB.prepare("SELECT note, created_at FROM place_requests WHERE from_user = ? AND status = 'open'").bind(u.id).first(); if (mr) myRequest = { note: mr.note, at: mr.created_at };
  } catch (e) { /* table absente */ }
  /* Avis d'arrivée : les personnes arrivées directement sous moi, pas encore vues (30 jours au plus) */
  const arrivals = rows0.filter(x => x.referred_by === u.id && x.arrival_ok == null && x.plan !== "attente" && x.id !== u.id && T - (x.created_at || 0) < 90 * 864e5).slice(0, 10)
    .map(x => ({ email: x.email, name: pName(x) }));
  /* Affiliation entre équipes : les demandes reçues (tête de réseau) et les miennes */
  let affilIn = [], affilOut = [];
  try {
    if (owner) affilIn = await Promise.all(((await env.DB.prepare("SELECT * FROM affil_requests WHERE to_team = ? AND status = 'open' ORDER BY created_at DESC LIMIT 5").bind(t.id).all()).results || []).map(async r => {
      const f = await env.DB.prepare("SELECT email, display_name FROM users WHERE id = ?").bind(r.from_user).first(), ft = r.from_team ? await env.DB.prepare("SELECT name FROM teams WHERE id = ?").bind(r.from_team).first() : null;
      const g = r.to_user ? await env.DB.prepare("SELECT email, display_name FROM users WHERE id = ?").bind(r.to_user).first() : null;
      return { id: r.id, name: f ? (f.display_name || f.email.split("@")[0]) : "?", team: ft ? ft.name : "", of: g ? (g.display_name || g.email.split("@")[0]) : "", note: r.note || "", at: r.created_at }; }));
    affilOut = await Promise.all(((await env.DB.prepare("SELECT id, to_team, status, created_at, decided_at FROM affil_requests WHERE from_user = ? AND (status = 'open' OR decided_at > ?) ORDER BY created_at DESC LIMIT 5").bind(u.id, T - 14 * 864e5).all()).results || []).map(async r => {
      const tt = await env.DB.prepare("SELECT name FROM teams WHERE id = ?").bind(r.to_team).first(); return { id: r.id, team: tt ? tt.name : "", status: r.status, at: r.created_at }; }));
  } catch (e) { /* table absente */ }
  const tm = await env.DB.prepare("SELECT min_deadline, below_min, price_month, price_year, merged_into FROM teams WHERE id = ?").bind(t.id).first().catch(() => null);
  const minRule = tm && !tm.price_month && !tm.price_year && !tm.merged_into ? { deadline: tm.min_deadline || null, below: !!tm.below_min, count: list.filter(x => x.paid).length } : null;
  /* Abonnement offert dès 5 personnes qui paient venues grâce à soi (worker/leadfree.js) : où on en est */
  let leadFree;
  try { const lf = await env.DB.prepare("SELECT lead_free FROM users WHERE id = ?").bind(u.id).first(); leadFree = { n: await directPayers(env, u.id), at: LEAD_FREE_AT, on: !!(lf && +lf.lead_free) }; } catch (e) { leadFree = undefined; }
  let gains = null; try { const g = await recSummary(env, u); gains = { month: g.month, pending: g.pending, toPay: g.toPay, people: g.people.filter(p => p.active).length }; } catch (e) { gains = null; }
  return json({ team: { arrivals, affilIn, affilOut, gains, leadFree, lineage, requests, myRequest, myName: meRow.display_name || undefined, minRule, teamPro: !!u.team_pro, podium, myRank, challenge, challenges, canLaunch: owner || !!sub, upName: upRow && upRow.id !== u.id ? (upRow.group_name || upRow.email.split("@")[0]) : undefined, canBravo: owner || !!sub, share: !!u.team_share, name: t.name, min, used: paying, missing: Math.max(0, min - paying), owner, active: u.plan === "equipe" || isPaid(u), ownSub: (u.plan !== "equipe" && isPaid(u)) || !!u.from_pro, fromPro: !!u.from_pro,
    code: t.code, link: `${env.APP_ORIGIN || url.origin}/app/?rejoindre=${t.code}&parrain=${await ensureRefCode(env, u)}`, members: owner ? list : undefined, sub, group: (rows0.find(x => x.id === u.id) || {}).group_name || undefined, kpi } });
}
/* Les 5 indicateurs d'un membre : relances (7 jours), ventes et CA du mois, nouveaux clients et prospects du mois,
   recommandations demandées, dernière activité (pour le statut actif / à accompagner / décroche). Aucun nom de client n'en sort. */
const OUT_TYPES = ["gen", "care", "relance", "pcontact", "suivi", "bouche", "news", "promo", "hint", "wake", "gift", "occasion"];
function memberStats(raw, T) {
  let d; try { d = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { d = null; }
  const day = ms => new Date(ms).toISOString().slice(0, 10), w7 = day(T - 7 * 864e5), m0 = day(T).slice(0, 8) + "01";
  if (!d) return { per: null, tod: { done: 0, tot: 0, dev: 0, hot: 0, rel: 0, nc: 0, rec: 0 }, hot7: 0, yFull: false, satOk: 0, satKo: 0, care7: 0, ai7: 0, aiP7: 0, rap: 0, r7: 0, v: 0, ca: 0, nc: 0, np: 0, rec: 0, last: null, cl: 0, dev7: 0, list: 0, hot: 0, warm: 0, cold: 0, dayDone: 0, dayTot: 0, streak: 0, full7: 0 };
  const real = a => (Array.isArray(a) ? a : []).filter(x => x && !x.example);
  const ev = real(d.events).filter(e => !e.skip), sales = real(d.sales), month = sales.filter(x => (x.date || "") >= m0);
  const dates = ev.filter(e => OUT_TYPES.includes(e.type)).map(e => e.date).concat(sales.map(x => x.date), real(d.clients).map(c => c.createdAt), real(d.prospects).map(c => c.createdAt)).filter(Boolean).sort();
  /* Ce que Recharge a rapporté ce mois-ci : même règle que l'écran Résultats (relance dans les 30 jours, prospect devenu client, recommandation) */
  const cl = new Map(real(d.clients).map(c => [c.id, c])), first = new Map();
  sales.forEach(x => { if (!first.has(x.clientId) || x.date < first.get(x.clientId)) first.set(x.clientId, x.date); });
  const dd = (a, b) => (new Date(a) - new Date(b)) / 864e5;
  const why = x => { const c = cl.get(x.clientId); if (!c) return false; const f = first.get(c.id) === x.date;
    if (f && ev.some(e => e.type === "pclient" && e.clientId === c.id)) return true;
    if (f && (c.referredBy || c.referredByName)) return true;
    return ev.some(e => e.clientId === c.id && OUT_TYPES.includes(e.type) && e.saleId !== x.id && e.date <= x.date && dd(x.date, e.date) <= 30); };
  const rap = Math.round(month.filter(why).reduce((t, x) => t + (+x.price || 0) * (+x.qty || 1), 0));
  /* Activité : plan du jour (fait / prévu, journal tenu par l'appli), série de jours où le plan est terminé, prospection, liste de noms, chaud / tiède / froid */
  const dl = d.dayLog && typeof d.dayLog === "object" ? d.dayLog : {}, today0 = day(T);
  const full = k => { const v = dl[k]; return Array.isArray(v) && v[1] > 0 && v[0] >= v[1]; };
  let streak = 0; for (let i = full(today0) ? 0 : 1; i < 60; i++) { if (full(day(T - i * 864e5))) streak++; else break; }
  let full7 = 0; for (let i = 0; i < 7; i++) if (full(day(T - i * 864e5))) full7++;
  const pr = real(d.prospects).filter(x => x.status === "open"), heat = x => ["chaud", "tiede", "froid"].includes(x.heat) ? x.heat : "tiede";
  const td = Array.isArray(dl[today0]) ? dl[today0] : [0, 0];
  const act = { cl: real(d.clients).length, dev7: ev.filter(e => ["pcontact", "gen", "bouche"].includes(e.type) && (e.date || "") >= w7).length,
    list: real(d.prospects).filter(x => x.note === "Liste de noms" || x.mkt === "w").length,
    hot: pr.filter(x => heat(x) === "chaud").length, warm: pr.filter(x => heat(x) === "tiede").length, cold: pr.filter(x => heat(x) === "froid").length,
    dayDone: +td[0] || 0, dayTot: +td[1] || 0, streak, full7 };
  // Avis des clients (7 jours) et usage du coach IA (7 jours) : des nombres seulement, jamais de nom
  real(d.clients).forEach(c => (Array.isArray(c.satLog) ? c.satLog : []).forEach(l => { if ((l.date || "") >= w7) { if (l.v === "ok") act.satOk = (act.satOk || 0) + 1; else if (l.v === "mixed" || l.v === "ko") act.satKo = (act.satKo || 0) + 1; } }));
  /* Aujourd'hui, en direct : prospection, contacts chauds, relances, nouveaux contacts, recommandations, plan du jour */
  const dev = e => ["pcontact", "gen", "bouche"].includes(e.type), hotIds = new Set(real(d.prospects).filter(x => x.heat === "chaud").map(x => x.id));
  const evT = ev.filter(e => e.date === today0), born = x => String(x.createdAt || "").slice(0, 10) === today0;
  act.tod = { done: act.dayDone, tot: act.dayTot, dev: evT.filter(dev).length, hot: evT.filter(e => e.type === "pcontact" && hotIds.has(e.prospectId)).length,
    rel: evT.filter(e => OUT_TYPES.includes(e.type) && !dev(e)).length, nc: real(d.clients).filter(born).length + real(d.prospects).filter(born).length, rec: evT.filter(e => e.type === "bouche").length };
  act.hot7 = ev.filter(e => e.type === "pcontact" && hotIds.has(e.prospectId) && (e.date || "") >= w7).length;
  act.yFull = full(day(T - 864e5));
  act.satOk = act.satOk || 0; act.satKo = act.satKo || 0; act.care7 = ev.filter(e => e.type === "care" && (e.date || "") >= w7).length;
  const cg = d.coachLog && typeof d.coachLog === "object" ? d.coachLog : {}; act.ai7 = 0; act.aiP7 = 0;
  Object.keys(cg).forEach(k => { if (k >= w7 && Array.isArray(cg[k])) { act.ai7 += +cg[k][0] || 0; act.aiP7 += +cg[k][1] || 0; } });
  return { ...act, rap, r7: ev.filter(e => OUT_TYPES.includes(e.type) && (e.date || "") >= w7).length, v: month.length,
    ca: Math.round(month.reduce((t, x) => t + (+x.price || 0) * (+x.qty || 1), 0)),
    nc: real(d.clients).filter(c => (c.createdAt || "") >= m0).length, np: real(d.prospects).filter(c => (c.createdAt || "") >= m0).length,
    rec: ev.filter(e => e.type === "bouche" && (e.date || "") >= m0).length, last: dates.length ? dates[dates.length - 1] : null, per: memberPeriods(d, T) };
}
/* Défi d'équipe : la valeur d'une personne entre le début et la fin du défi (jours de plan complet, ou actions de prospection) */
function chalValue(raw, ch, T) {
  const d = raw && typeof raw === "object" ? raw : null; if (!d || !ch) return 0;
  const end = Math.min(T, Date.parse(ch.end + "T23:59:59Z")), day = ms => new Date(ms).toISOString().slice(0, 10);
  if (ch.kind === "plan") { const dl = d.dayLog || {}; let n = 0;
    for (let x = Date.parse(ch.start + "T00:00:00Z"); x <= end; x += 864e5) { const v = dl[day(x)]; if (Array.isArray(v) && v[1] > 0 && v[0] >= v[1]) n++; } return n; }
  const e1 = day(end), inR = x => x && x >= ch.start && x <= e1, real = a => (Array.isArray(a) ? a : []).filter(x => x && !x.example);
  const ev = real(d.events).filter(e => !e.skip && inR(e.date)), dev = ["pcontact", "gen", "bouche"];
  if (ch.kind === "hot") { const hot = new Set(real(d.prospects).filter(x => x.heat === "chaud").map(x => x.id)); return ev.filter(e => e.type === "pcontact" && hot.has(e.prospectId)).length; }
  if (ch.kind === "relance") return ev.filter(e => OUT_TYPES.includes(e.type) && !dev.includes(e.type)).length;
  if (ch.kind === "reco") return ev.filter(e => e.type === "bouche").length;
  if (ch.kind === "contacts") return real(d.clients).concat(real(d.prospects)).filter(x => inR(String(x.createdAt || "").slice(0, 10))).length;
  return ev.filter(e => dev.includes(e.type)).length;   // prospection
}
const CH_KINDS = ["plan", "prosp", "hot", "relance", "reco", "contacts"], CH_MODES = ["defi", "challenge", "teams"];
/* Les responsables gèrent leur partie : la tête de réseau tout le réseau, un responsable de groupe les personnes sous lui */
async function teamPlace(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  return placeCore(env, u, body);
}
async function placeCore(env, u, body) {
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const t = await env.DB.prepare("SELECT id, owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
  const rows = (await env.DB.prepare("SELECT id, email, referred_by FROM users WHERE team_id = ?").bind(t.id).all()).results || [];
  const byId = new Map(rows.map(x => [x.id, x])), byE = new Map(rows.map(x => [x.email, x]));
  const below = (x, lead) => { for (let p = x.referred_by, n = 0; p && n < 50; p = (byId.get(p) || {}).referred_by, n++) if (p === lead) return true; return false; };
  const owner = t.owner_id === u.id;
  const target = byE.get(String(body.email || "").trim().toLowerCase());
  if (!target) throw new HttpError(404, "Cette personne ne fait pas partie de l'équipe.");
  const mine = x => owner || below(x, u.id);
  const group = body.group === undefined ? undefined : (String(body.group || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || null);
  if (target.id === u.id) {   // renommer son propre groupe
    if (group === undefined) throw new HttpError(400, "Rien à changer.");
    await env.DB.prepare("UPDATE users SET group_name = ? WHERE id = ?").bind(group, u.id).run(); return json({ ok: true });
  }
  if (!mine(target)) throw new HttpError(403, "Vous ne gérez que les personnes de votre groupe.");
  let under = target.referred_by;
  if (body.under !== undefined) {
    const ue = String(body.under || "").trim().toLowerCase();
    const nu = ue ? byE.get(ue) : (owner ? byId.get(t.owner_id) : u);
    if (!nu) throw new HttpError(400, "La personne du dessus doit faire partie de l'équipe.");
    if (!(owner || nu.id === u.id || below(nu, u.id))) throw new HttpError(403, "Vous ne pouvez placer quelqu'un que dans votre groupe.");
    if (nu.id === target.id || below(nu, target.id)) throw new HttpError(400, "Impossible : cela ferait une boucle.");
    under = nu.id;
  }
  await env.DB.prepare("UPDATE users SET referred_by = ?, arrival_ok = 1" + (group !== undefined ? ", group_name = ?" : "") + " WHERE id = ?").bind(...(group !== undefined ? [under, group, target.id] : [under, target.id])).run();
  return json({ ok: true });
}
/* ---------- Places en attente et demandes de placement ----------
   Une place en attente = une personne du réseau qui n'est pas encore sur Recharge (ex. une marraine arrivée plus tard).
   Seuls la tête de réseau et les responsables (pour leur partie) en créent ; la personne prend sa place avec son lien, à usage unique. */
const cleanName = v => String(v || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40);
async function teamRows(env, teamId) {
  const rows = (await env.DB.prepare("SELECT id, email, plan, referred_by, group_name, display_name, spot_token FROM users WHERE team_id = ?").bind(teamId).all()).results || [];
  const byId = new Map(rows.map(x => [x.id, x]));
  const below = (x, lead) => { for (let p = x.referred_by, n = 0; p && n < 50; p = (byId.get(p) || {}).referred_by, n++) if (p === lead) return true; return false; };
  return { rows, byId, byE: new Map(rows.map(x => [x.email, x])), below };
}
async function teamSpot(request, env, url) {
  const u = await auth(request, env), body = await readJson(request);
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const t = await env.DB.prepare("SELECT id, owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
  const { byE, byId, below } = await teamRows(env, t.id), owner = t.owner_id === u.id, mine = x => owner || x.id === u.id || below(x, u.id);
  if (body.info) {   // partenaire sans Recharge : ses chiffres du mois, notés à la main par une personne au-dessus
    const sp = byE.get(String(body.info).toLowerCase());
    if (!sp || sp.plan !== "attente" || !(owner || below(sp, u.id))) throw new HttpError(404, "Partenaire introuvable.");
    const n = v => Math.max(0, Math.min(1e7, Math.round(+v || 0)));
    const m = { month: new Date().toISOString().slice(0, 7), ca: n(body.ca), v: n(body.v), nc: n(body.nc), rec: n(body.rec), at: now() };
    const rank = String(body.rank || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 40); if (rank) m.rank = rank;
    await env.DB.prepare("UPDATE users SET spot_info = ? WHERE id = ?").bind(JSON.stringify(m), sp.id).run();
    return json({ ok: true, manual: m });
  }
  if (body.remove) {   // retirer une place jamais prise : ses personnes remontent d'un cran, rien n'est supprimé
    const sp = byE.get(String(body.remove).toLowerCase());
    if (!sp || sp.plan !== "attente" || !(owner || below(sp, u.id))) throw new HttpError(404, "Place introuvable.");
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET referred_by = ? WHERE team_id = ? AND referred_by = ?").bind(sp.referred_by, t.id, sp.id),
      env.DB.prepare("UPDATE users SET plan = 'attente_retiree', team_id = NULL, spot_token = NULL WHERE id = ?").bind(sp.id)
    ]);
    return json({ ok: true });
  }
  const name = cleanName(body.name);
  if (name.length < 2) throw new HttpError(400, "Donnez un prénom à cette place.");
  const up = body.under ? byE.get(String(body.under).toLowerCase()) : (owner ? byId.get(t.owner_id) : u);
  if (!up || !mine(up)) throw new HttpError(403, "Vous ne pouvez créer une place que dans votre partie du réseau.");
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND plan = 'attente'").bind(t.id).first();
  if (n && n.n >= 50) throw new HttpError(429, "Trop de places en attente dans ce réseau. Retirez celles qui ne servent plus.");
  const id = crypto.randomUUID(), token = randomToken(18);
  const kids = (Array.isArray(body.kids) ? body.kids : []).slice(0, 50).map(e => byE.get(String(e).toLowerCase())).filter(Boolean);
  for (const k of kids) if (!mine(k) || k.id === u.id || k.id === t.owner_id || k.id === up.id || below(up, k.id)) throw new HttpError(403, "Vous ne pouvez ranger sous cette place que des personnes de votre partie, en dessous d'elle.");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, email, plan, created_at, team_id, referred_by, display_name, spot_token) VALUES (?, ?, 'attente', ?, ?, ?, ?, ?)").bind(id, `place-${id}@attente.invalid`, now(), t.id, up.id, name, token),
    ...kids.map(k => env.DB.prepare("UPDATE users SET referred_by = ? WHERE id = ?").bind(id, k.id))
  ]);
  return json({ ok: true, link: `${env.APP_ORIGIN || url.origin}/app/?place=${token}` });
}
async function spotByToken(env, raw) {
  const tok = String(raw || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  if (tok.length < 16) return null;
  return env.DB.prepare("SELECT u.id, u.team_id, u.referred_by, u.display_name, t.name AS team_name, t.owner_id FROM users u JOIN teams t ON t.id = u.team_id WHERE u.spot_token = ? AND u.plan = 'attente'").bind(tok).first();
}
async function teamSpotInfo(env, url) {
  const sp = await spotByToken(env, url.searchParams.get("t"));
  if (!sp) throw new HttpError(404, "Ce lien n'est plus valable : demandez-en un nouveau à votre responsable.");
  const up = sp.referred_by ? await env.DB.prepare("SELECT email, group_name, display_name FROM users WHERE id = ?").bind(sp.referred_by).first() : null;
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND team_id = ?").bind(sp.id, sp.team_id).first();
  return json({ name: sp.display_name, team: sp.team_name, upName: up ? (up.display_name || up.group_name || up.email.split("@")[0]) : null, below: (n && n.n) || 0 });
}
async function teamClaim(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  const sp = await spotByToken(env, body.token);
  if (!sp) throw new HttpError(404, "Ce lien n'est plus valable : demandez-en un nouveau à votre responsable.");
  if (u.team_id && u.team_id !== sp.team_id) {
    const own = await env.DB.prepare("SELECT id FROM teams WHERE owner_id = ? AND id = ?").bind(u.id, u.team_id).first();
    throw new HttpError(409, own ? "Vous avez déjà votre propre réseau. Pour le placer sous celui-ci, ouvrez le lien d'équipe de la personne du dessus : « Rejoindre avec mon équipe »." : "Vous faites déjà partie d'une autre équipe. Parlez-en à votre responsable.");
  }
  if (sp.owner_id === u.id) throw new HttpError(400, "C'est votre propre réseau.");
  if (u.team_id === sp.team_id) {   // déjà dans le réseau : on vérifie qu'on ne crée pas de boucle (prendre une place sous soi-même)
    const { byId } = await teamRows(env, sp.team_id);
    for (let p = sp.referred_by, n = 0; p && n < 50; p = (byId.get(p) || {}).referred_by, n++) if (p === u.id) throw new HttpError(400, "Cette place est sous vous dans le réseau : demandez à votre responsable de vous déplacer.");
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET referred_by = ? WHERE team_id = ? AND referred_by = ? AND id != ?").bind(u.id, sp.team_id, sp.id, u.id),
    env.DB.prepare("UPDATE users SET team_id = ?, referred_by = ?, display_name = COALESCE(display_name, ?) WHERE id = ?").bind(sp.team_id, sp.referred_by, sp.display_name, u.id),
    env.DB.prepare("UPDATE users SET plan = 'attente_prise', team_id = NULL, spot_token = NULL, referred_by = NULL WHERE id = ?").bind(sp.id)
  ]);
  return json({ ok: true, team: sp.team_name });
}
async function teamRequest(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const me = await env.DB.prepare("SELECT referred_by FROM users WHERE id = ?").bind(u.id).first();
  if (!me || !me.referred_by) throw new HttpError(400, "Vous êtes en haut du réseau : placez directement vos partenaires.");
  /* au-dessus, une place en attente ne peut pas répondre : la demande va à la première vraie personne au-dessus */
  { const { byId } = await teamRows(env, u.team_id); for (let n = 0; n < 50; n++) { const x = byId.get(me.referred_by); if (!x || x.plan !== "attente" || !x.referred_by) break; me.referred_by = x.referred_by; } }
  if (body.cancel) { await env.DB.prepare("UPDATE place_requests SET status = 'cancelled' WHERE from_user = ? AND status = 'open'").bind(u.id).run(); return json({ ok: true }); }
  const note = String(body.note || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 200);
  if (note.length < 2) throw new HttpError(400, "Écrivez les prénoms des personnes que vous avez fait venir.");
  await env.DB.batch([
    env.DB.prepare("UPDATE place_requests SET status = 'cancelled' WHERE from_user = ? AND status = 'open'").bind(u.id),
    env.DB.prepare("INSERT INTO place_requests (id, team_id, from_user, to_user, note, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), u.team_id, u.id, me.referred_by, note, now())
  ]);
  return json({ ok: true });
}
async function teamRequestAnswer(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  const r = await env.DB.prepare("SELECT * FROM place_requests WHERE id = ? AND status = 'open'").bind(String(body.id || "")).first();
  const t = r ? await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(r.team_id).first() : null;
  if (!r || r.team_id !== u.team_id || (r.to_user !== u.id && !(t && t.owner_id === u.id))) throw new HttpError(404, "Demande introuvable.");
  if (body.accept) {
    const from = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(r.from_user).first();
    const emails = (Array.isArray(body.emails) ? body.emails : []).slice(0, 30);
    if (!from || !emails.length) throw new HttpError(400, "Choisissez les personnes à ranger sous elle.");
    for (const e of emails) await placeCore(env, u, { email: e, under: from.email });
  }
  await env.DB.prepare("UPDATE place_requests SET status = ? WHERE id = ?").bind(body.accept ? "done" : "refused", r.id).run();
  return json({ ok: true });
}
/* Défi d'équipe : lancé ou arrêté par la tête de réseau, visible par toute l'équipe */
async function teamChallenge(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  const t = u.team_id ? await env.DB.prepare("SELECT id, owner_id FROM teams WHERE id = ?").bind(u.team_id).first() : null;
  if (!t || t.owner_id !== u.id) throw new HttpError(403, "Seule la tête de réseau lance un défi d'équipe.");
  if (body.stop === true) { await env.DB.prepare("UPDATE teams SET challenge = NULL WHERE id = ?").bind(t.id).run(); return json({ ok: true }); }
  const kind = body.kind === "prosp" ? "prosp" : "plan", days = Math.max(3, Math.min(30, parseInt(body.days, 10) || 7));
  const target = Math.max(1, Math.min(kind === "plan" ? days : 500, parseInt(body.target, 10) || (kind === "plan" ? 5 : 20)));
  const start = day0(Date.now()), end = day0(Date.now() + (days - 1) * 864e5);
  const ch = { kind, target, days, start, end };
  await env.DB.prepare("UPDATE teams SET challenge = ? WHERE id = ?").bind(JSON.stringify(ch), t.id).run();
  return json({ ok: true, challenge: ch });
}
/* Défis (tous ensemble vers un objectif) et challenges (qui fait le plus ; ou équipes contre équipes), pour sa propre lignée */
async function teamChallenges(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const t = await env.DB.prepare("SELECT id, owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
  if (body.stop) {
    const c = await env.DB.prepare("SELECT by_user FROM challenges WHERE id = ? AND team_id = ?").bind(String(body.stop), t.id).first();
    if (!c || (c.by_user !== u.id && t.owner_id !== u.id)) throw new HttpError(403, "Seule la personne qui l'a lancé peut l'arrêter.");
    await env.DB.prepare("UPDATE challenges SET stopped = 1 WHERE id = ?").bind(String(body.stop)).run(); return json({ ok: true });
  }
  const kids = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND referred_by = ?").bind(t.id, u.id).first()) || {};
  if (t.owner_id !== u.id && !kids.n) throw new HttpError(403, "Il faut au moins une personne dans votre équipe pour lancer un défi.");
  const mode = CH_MODES.includes(body.mode) ? body.mode : "defi", kind = CH_KINDS.includes(body.kind) ? body.kind : "plan";
  if (mode === "teams" && (kids.n || 0) < 2 && t.owner_id !== u.id) throw new HttpError(400, "Il faut au moins deux groupes sous vous pour un challenge entre équipes.");
  const days = Math.max(3, Math.min(31, parseInt(body.days, 10) || 7));
  const target = mode === "defi" ? Math.max(1, Math.min(kind === "plan" ? days : 1000, parseInt(body.target, 10) || 1)) : null;
  const act = await env.DB.prepare("SELECT COUNT(*) AS n FROM challenges WHERE team_id = ? AND by_user = ? AND stopped = 0 AND end_day >= ?").bind(t.id, u.id, day0(Date.now())).first();
  if (act && act.n >= 3) throw new HttpError(400, "Trois défis ou challenges en cours au maximum : arrêtez-en un d'abord.");
  const prize = String(body.prize || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80) || null;
  const id = crypto.randomUUID(), start = day0(Date.now()), end = day0(Date.now() + (days - 1) * 864e5);
  await env.DB.prepare("INSERT INTO challenges (id, team_id, by_user, mode, kind, target, days, start, end_day, prize, stopped, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)")
    .bind(id, t.id, u.id, mode, kind, target, days, start, end, prize, now()).run();
  return json({ ok: true, id });
}
/* Bravo dans l'appli : de la tête de réseau ou d'un responsable vers une personne de son groupe */
async function teamBravo(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const t = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
  const rows = (await env.DB.prepare("SELECT id, email, referred_by, group_name FROM users WHERE team_id = ?").bind(u.team_id).all()).results || [];
  const byId = new Map(rows.map(x => [x.id, x])), to = rows.find(x => x.email === String(body.email || "").trim().toLowerCase());
  if (!to || to.id === u.id) throw new HttpError(404, "Cette personne ne fait pas partie de votre groupe.");
  let ok = t && t.owner_id === u.id; for (let p = to.referred_by, n = 0; !ok && p && n < 50; p = (byId.get(p) || {}).referred_by, n++) if (p === u.id) ok = true;
  if (!ok) throw new HttpError(403, "Vous ne pouvez féliciter que les personnes de votre groupe.");
  const text = String(body.text || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 240);
  if (text.length < 2) throw new HttpError(400, "Écrivez un petit mot.");
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM kudos WHERE to_user = ? AND created_at > ?").bind(to.id, now() - 864e5).first();
  if (recent && recent.n >= 10) throw new HttpError(429, "Assez de bravos pour aujourd'hui : elle ou il les verra en ouvrant l'appli.");
  const me = rows.find(x => x.id === u.id) || {}, from = String(body.fromName || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || me.group_name || u.email.split("@")[0];
  await env.DB.prepare("INSERT INTO kudos (id, to_user, from_label, text, created_at, seen) VALUES (?, ?, ?, ?, ?, 0)").bind(crypto.randomUUID(), to.id, from, text, now()).run();
  return json({ ok: true });
}
/* Les bravos reçus (non vus) : affichés à l'ouverture de l'appli, puis marqués comme vus */
async function teamKudos(request, env) {
  const u = await auth(request, env);
  const r = (await env.DB.prepare("SELECT id, from_label, text, created_at FROM kudos WHERE to_user = ? AND seen = 0 ORDER BY created_at LIMIT 5").bind(u.id).all()).results || [];
  if (r.length) await env.DB.prepare("UPDATE kudos SET seen = 1 WHERE to_user = ? AND seen = 0").bind(u.id).run();
  return json({ kudos: r.map(x => ({ from: x.from_label, text: x.text })) });
}
/* Inviter par email : la réponse est toujours la même, que la personne soit déjà sur Recharge ou non (personne ne peut s'en servir pour fouiller).
   Le lien envoyé fait le tri à l'ouverture. Limite : 30 invitations par 24 h, pas deux fois la même adresse en 7 jours. */
async function teamInvite(request, env, url) {
  const u = await auth(request, env), body = await readJson(request);
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const t = await env.DB.prepare("SELECT name, code FROM teams WHERE id = ?").bind(u.team_id).first();
  const list = [...new Set((Array.isArray(body.emails) ? body.emails : String(body.emails || "").split(/[\s,;]+/)).map(e => cleanEmail(e)).filter(e => validEmail(e) && e !== u.email))].slice(0, 15);
  if (!list.length) throw new HttpError(400, "Indiquez au moins une adresse email valable.");
  const day = await env.DB.prepare("SELECT COUNT(*) AS n FROM team_invites WHERE user_id = ? AND created_at > ?").bind(u.id, now() - 864e5).first();
  let room = Math.max(0, 30 - ((day && day.n) || 0));
  if (!room) throw new HttpError(429, "Vous avez envoyé beaucoup d'invitations aujourd'hui : réessayez demain, ou partagez votre lien sur WhatsApp.");
  const from = String(body.fromName || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || u.email.split("@")[0];
  const link = `${env.APP_ORIGIN || url.origin}/app/?rejoindre=${t.code}&parrain=${await ensureRefCode(env, u)}`;
  for (const e of list) {
    if (!room) break;
    const dup = await env.DB.prepare("SELECT 1 FROM team_invites WHERE user_id = ? AND email = ? AND created_at > ?").bind(u.id, e, now() - 7 * 864e5).first();
    if (dup) continue;
    await env.DB.prepare("INSERT INTO team_invites (user_id, email, created_at) VALUES (?, ?, ?)").bind(u.id, e, now()).run(); room--;
    if (env.RESEND_API_KEY) await sendTeamInvite(env, e, from, t.name, link);
  }
  return json({ ok: true });
}
async function sendTeamInvite(env, email, from, team, link) {
  const e = x => String(x).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const subject = `${from} vous invite dans « ${team} » sur Recharge`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5f2"><div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;color:#101312">
    <p style="font-size:20px;font-weight:bold;margin:0 0 14px">${e(from)} vous invite dans « ${e(team)} »</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 14px">Recharge vous dit chaque jour quels clients relancer, au bon moment, avec le message prêt à envoyer. Votre équipe suit ses progrès ensemble.</p>
    <p style="font-size:16px;line-height:1.5;margin:0 0 22px">Ce lien vous place au bon endroit. Vous avez déjà Recharge ? Vous gardez tout : vos clients, votre abonnement et, si vous avez une équipe, toute votre équipe, si vous l'acceptez.</p>
    <p style="margin:0 0 24px"><a href="${e(link)}" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:999px">Rejoindre l'équipe</a></p>
    <p style="font-size:13px;color:#6b706e;line-height:1.5;margin:0">Vous n'attendiez pas cet email ? Ignorez-le simplement : rien ne se passe sans vous.</p></div></body></html>`;
  const text = `${from} vous invite dans « ${team} » sur Recharge.\n\nRejoindre : ${link}\n\nVous avez déjà Recharge ? Vous gardez tout. Rien ne se passe sans votre accord.`;
  try { const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], reply_to: env.EMAIL_REPLY_TO || undefined, subject, html, text }) });
    if (!r.ok) console.error("invitation équipe", r.status); } catch (err) { console.error("invitation équipe", err && err.message); }
}
/* Le membre choisit de partager (ou non) ses chiffres avec sa tête de réseau */
async function teamShare(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  await env.DB.prepare("UPDATE users SET team_share = ? WHERE id = ?").bind(body.share === true ? 1 : 0, u.id).run();
  return json({ ok: true, share: body.share === true });
}
/* Une équipe entière passe sous une personne d'un autre réseau : rien n'est supprimé, la tête de l'équipe du dessous en reste la responsable */
async function mergeTeam(env, mine, toTeamId, upId, headId) {
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE team_id = ?").bind(mine.id).first();
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET team_id = ? WHERE team_id = ? OR id = ?").bind(toTeamId, mine.id, headId),
    env.DB.prepare("UPDATE users SET referred_by = ?, group_name = COALESCE(group_name, ?), arrival_ok = 1 WHERE id = ?").bind(upId, mine.name, headId),
    env.DB.prepare("UPDATE teams SET merged_into = ? WHERE id = ?").bind(toTeamId, mine.id),
    env.DB.prepare("UPDATE teams SET merged_into = ? WHERE merged_into = ?").bind(toTeamId, mine.id),
    env.DB.prepare("UPDATE private_codes SET team_id = ?, under_id = COALESCE(under_id, ?) WHERE team_id = ?").bind(toTeamId, headId, mine.id),
    env.DB.prepare("UPDATE affil_requests SET status = 'cancelled', decided_at = ? WHERE (to_team = ? OR from_team = ?) AND status = 'open'").bind(Date.now(), mine.id, mine.id)
  ]);
  return (n && n.n) || 1;
}
/* Demande d'affiliation : « je suis au-dessus de cette équipe ». Recharge ne peut pas vérifier l'organigramme d'une marque :
   la seule preuve, c'est l'accord de la tête de réseau de l'équipe du dessous. Rien ne bouge sans elle. */
async function teamAffil(request, env, url) {
  const u = await auth(request, env), b = await readJson(request), T = Date.now();
  const pName = x => x.display_name || String(x.email || "").split("@")[0];
  if (b.decide) {   // la tête de réseau du dessous accepte ou refuse
    const r = await env.DB.prepare("SELECT * FROM affil_requests WHERE id = ? AND status = 'open'").bind(String(b.decide)).first();
    if (!r) throw new HttpError(404, "Cette demande n'est plus en cours.");
    const mine = await env.DB.prepare("SELECT id, name, owner_id, merged_into FROM teams WHERE id = ?").bind(r.to_team).first();
    if (!mine || mine.owner_id !== u.id || mine.merged_into) throw new HttpError(403, "Seule la tête de réseau de cette équipe peut répondre.");
    if (b.accept !== true) { await env.DB.prepare("UPDATE affil_requests SET status = 'refused', decided_at = ? WHERE id = ?").bind(T, r.id).run(); return json({ ok: true, refused: true }); }
    const up = await env.DB.prepare("SELECT id, team_id, email FROM users WHERE id = ?").bind(r.from_user).first();
    const tg = r.to_user ? await env.DB.prepare("SELECT id, team_id, referred_by, display_name, email FROM users WHERE id = ?").bind(r.to_user).first() : null;
    if (up && tg && tg.team_id === mine.id && tg.id !== mine.owner_id) {
      /* L'upline se place juste au-dessus de sa downline la plus proche, avec sa propre équipe si elle en a une */
      const above = tg.referred_by || mine.owner_id;
      if (above === up.id) { await env.DB.prepare("UPDATE affil_requests SET status = 'accepted', decided_at = ? WHERE id = ?").bind(T, r.id).run(); return json({ ok: true, accepted: true, name: mine.name, moved: 0 }); }
      let moved = 1;
      const upT = up.team_id && up.team_id !== mine.id ? await env.DB.prepare("SELECT id, name, owner_id FROM teams WHERE id = ?").bind(up.team_id).first() : null;
      if (up.team_id && up.team_id !== mine.id && (!upT || upT.owner_id !== up.id)) { await env.DB.prepare("UPDATE affil_requests SET status = 'cancelled', decided_at = ? WHERE id = ?").bind(T, r.id).run(); throw new HttpError(409, "Cette personne est entre-temps entrée dans un autre réseau : demande annulée."); }
      await env.DB.prepare("UPDATE affil_requests SET status = 'accepted', decided_at = ? WHERE id = ?").bind(T, r.id).run();
      if (upT) moved = await mergeTeam(env, upT, mine.id, above, up.id);
      else await env.DB.prepare("UPDATE users SET team_id = ?, referred_by = ?, arrival_ok = 1 WHERE id = ?").bind(mine.id, above, up.id).run();
      await env.DB.prepare("UPDATE users SET referred_by = ?, arrival_ok = 1 WHERE id = ?").bind(up.id, tg.id).run();
      await affilMail(env, url, up.email, `Recharge : c'est relié, ${pName(tg)} est dans votre downline`, `Bonjour,\n\nLa tête de réseau de « ${mine.name} » a accepté : vous êtes maintenant juste au-dessus de ${pName(tg)}, avec tout ce qui est sous elle.\n\nOuvrez Recharge, onglet Équipe.\n${env.APP_ORIGIN || url.origin}/app/\n\nL'équipe Recharge`);
      return json({ ok: true, accepted: true, name: mine.name, moved, under: pName(tg) });
    }
    if (up && (!up.team_id || up.team_id === mine.id)) {
      /* L'upline n'a pas d'équipe, ou elle est déjà dans la mienne mais plus bas : elle prend la tête, je passe juste sous elle */
      await env.DB.prepare("UPDATE affil_requests SET status = 'accepted', decided_at = ? WHERE id = ?").bind(T, r.id).run();
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE team_id = ?").bind(mine.id).first();
      await env.DB.batch([
        env.DB.prepare("UPDATE teams SET owner_id = ? WHERE id = ?").bind(up.id, mine.id),
        env.DB.prepare("UPDATE users SET team_id = ?, referred_by = NULL, arrival_ok = 1 WHERE id = ?").bind(mine.id, up.id),
        env.DB.prepare("UPDATE users SET referred_by = ?, arrival_ok = 1 WHERE id = ?").bind(up.id, u.id),
        env.DB.prepare("UPDATE affil_requests SET status = 'cancelled', decided_at = ? WHERE to_team = ? AND status = 'open'").bind(T, mine.id)
      ]);
      await affilMail(env, url, up.email, `Recharge : « ${mine.name} » a accepté, vous êtes son upline`, `Bonjour,\n\n${pName(u)} a accepté votre demande : vous êtes maintenant en haut du réseau « ${mine.name} », et toute son équipe est dans votre downline.\n\nOuvrez Recharge, onglet Équipe.\n${env.APP_ORIGIN || url.origin}/app/\n\nL'équipe Recharge`);
      return json({ ok: true, accepted: true, name: mine.name, moved: (n && n.n) || 1, top: true });
    }
    if (!up) { await env.DB.prepare("UPDATE affil_requests SET status = 'cancelled', decided_at = ? WHERE id = ?").bind(T, r.id).run(); throw new HttpError(409, "La personne qui a fait la demande n'est plus dans un réseau : demande annulée."); }
    const upT = await env.DB.prepare("SELECT id, name FROM teams WHERE id = ?").bind(up.team_id).first();
    await env.DB.prepare("UPDATE affil_requests SET status = 'accepted', decided_at = ? WHERE id = ?").bind(T, r.id).run();
    const moved = await mergeTeam(env, mine, up.team_id, up.id, u.id);
    await affilMail(env, url, up.email, `Recharge : « ${mine.name} » a accepté, elle est dans votre downline`, `Bonjour,\n\n${pName(u)} a accepté votre demande : toute son équipe « ${mine.name} » est maintenant dans votre downline.\n\nOuvrez Recharge, onglet Équipe.\n${env.APP_ORIGIN || url.origin}/app/\n\nL'équipe Recharge`);
    return json({ ok: true, accepted: true, name: upT ? upT.name : "", moved });
  }
  if (b.cancel) { await env.DB.prepare("UPDATE affil_requests SET status = 'cancelled', decided_at = ? WHERE id = ? AND from_user = ? AND status = 'open'").bind(T, String(b.cancel), u.id).run(); return json({ ok: true }); }
  const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const to = code.length >= 4 ? await env.DB.prepare("SELECT id, name, owner_id, merged_into FROM teams WHERE code = ?").bind(code).first() : null;
  if (!to) throw new HttpError(404, "Aucune équipe avec ce code. Demandez-le à la tête de réseau de cette équipe (onglet Équipe › Gérer).");
  const refT = cleanRef(b.ref).length >= 4 ? await env.DB.prepare("SELECT id, team_id, referred_by, plan FROM users WHERE ref_code = ?").bind(cleanRef(b.ref)).first() : null;
  const target = refT && refT.team_id === to.id && refT.id !== to.owner_id && refT.plan !== "attente" ? refT : null;
  if (target && target.id === u.id) throw new HttpError(400, "C'est votre propre lien : demandez celui de la personne sous vous.");
  if (target) {   // déjà au-dessus d'elle ? rien à faire
    let x = target, n = 0;
    while (x && x.referred_by && n++ < 60) { if (x.referred_by === u.id) throw new HttpError(400, "Vous êtes déjà au-dessus de cette personne."); x = await env.DB.prepare("SELECT id, referred_by FROM users WHERE id = ?").bind(x.referred_by).first(); }
  }
  if (!target && to.owner_id === u.id) throw new HttpError(400, "C'est votre propre équipe.");
  if (u.team_id && to.merged_into === u.team_id) throw new HttpError(400, "Cette équipe fait déjà partie de votre réseau.");
  if (u.team_id && to.id !== u.team_id) { const myT0 = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(u.team_id).first(); if (!myT0 || myT0.owner_id !== u.id) throw new HttpError(409, "Vous êtes déjà dans le réseau d'une autre personne : c'est votre tête de réseau qui peut faire cette demande."); }
  if (to.merged_into) throw new HttpError(409, "Cette équipe est déjà rattachée à un autre réseau. Parlez-en avec sa tête de réseau, ou écrivez à bonjour@getrecharge.fr.");
  if (to.owner_id === u.id) throw new HttpError(400, "C'est votre propre équipe.");
  const open = await env.DB.prepare("SELECT COUNT(*) AS n FROM affil_requests WHERE from_user = ? AND status = 'open'").bind(u.id).first();
  if (open && open.n >= 5) throw new HttpError(429, "Vous avez déjà 5 demandes en cours. Attendez une réponse, ou annulez-en une.");
  const dup = await env.DB.prepare("SELECT id FROM affil_requests WHERE from_user = ? AND to_team = ? AND status = 'open'").bind(u.id, to.id).first();
  if (u.team_id === to.id && !target) { const meT = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(to.id).first(); if (meT && meT.owner_id === u.id) throw new HttpError(400, "C'est votre propre équipe."); }
  if (dup) throw new HttpError(409, "Votre demande est déjà envoyée à cette équipe.");
  const note = String(b.note || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 300);
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO affil_requests (id, from_user, from_team, to_team, note, status, created_at, to_user) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)").bind(id, u.id, (u.team_id && u.team_id !== to.id) ? u.team_id : "", to.id, note, T, target ? target.id : null).run();
  /* la tête de réseau du dessous est prévenue par email (et dans l'appli, onglet Équipe) */
  const head = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(to.owner_id).first(), me = await env.DB.prepare("SELECT email, display_name FROM users WHERE id = ?").bind(u.id).first();
  const myT = u.team_id && u.team_id !== to.id ? await env.DB.prepare("SELECT name FROM teams WHERE id = ?").bind(u.team_id).first() : null;
  if (head) await affilMail(env, url, head.email, `Recharge : ${pName(me)} se présente comme votre upline`,
    `Bonjour,\n\n${pName(me)}${myT ? ` (réseau « ${myT.name} »)` : ""} indique être votre upline et demande à relier votre équipe « ${to.name} » à sa place dans Recharge : votre équipe serait dans sa downline.${note ? `\n\nSon message : « ${note} »` : ""}\n\nRien ne change sans votre accord. Pour accepter ou refuser : ouvrez Recharge, onglet Équipe.\n${env.APP_ORIGIN || url.origin}/app/\n\nSi vous acceptez : vous restez responsable de votre équipe, personne ne perd rien, vos clients restent à vous.\n\nL'équipe Recharge`);
  return json({ ok: true, name: to.name });
}
async function affilMail(env, url, to, subject, text) {
  if (!env.RESEND_API_KEY || !to) return;
  try { await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }) }); } catch (e) {}
}
/* Avis d'arrivée : la responsable confirme « c'est bon » (ou range la personne ailleurs avec « Placer sous ») */
async function teamArrival(request, env) {
  const u = await auth(request, env), b = await readJson(request);
  if (!u.team_id) throw new HttpError(400, "Vous ne faites partie d'aucune équipe.");
  const t = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
  const x = await env.DB.prepare("SELECT id, referred_by FROM users WHERE team_id = ? AND email = ?").bind(u.team_id, String(b.email || "").toLowerCase()).first();
  if (!x || !(x.referred_by === u.id || (t && t.owner_id === u.id))) throw new HttpError(404, "Personne introuvable sous vous.");
  if (b.reject === true) {
    /* « Ce n'est pas ma partenaire » : elle sort de l'équipe, son abonnement continue au prix Pro (rien n'est coupé) ;
       les personnes rangées sous elle remontent sous la personne qui refuse. */
    if (t && t.owner_id === x.id) throw new HttpError(400, "Impossible pour la tête de réseau.");
    const v = await env.DB.prepare("SELECT id, email, plan, stripe_sub, founder, from_pro FROM users WHERE id = ?").bind(x.id).first();
    const tn = await env.DB.prepare("SELECT name FROM teams WHERE id = ?").bind(u.team_id).first();
    await env.DB.prepare("UPDATE users SET referred_by = ? WHERE referred_by = ? AND team_id = ?").bind(u.id, x.id, u.team_id).run();
    let toPro = false;
    if (v.plan === "equipe" && v.stripe_sub && env.STRIPE_SECRET_KEY) {
      try { await switchPart(env, v, "equipe", "pro"); await stripeApi(env, "POST", `subscriptions/${v.stripe_sub}`, { metadata: { tier: "pro", team_name: "", from_pro: "" } }); toPro = true; }
      catch (e) { console.error("refus d'arrivée : passage en Pro", e && e.message); }
    }
    await env.DB.prepare(`UPDATE users SET team_id = NULL, referred_by = NULL, arrival_ok = NULL, from_pro = NULL${toPro || v.plan === "equipe" ? ", plan = 'pro'" : ""} WHERE id = ?`).bind(x.id).run();
    await affilMail(env, null, v.email, "Recharge : votre équipe",
      `Bonjour,\n\nLa personne au-dessus de vous dans l'équipe « ${(tn && tn.name) || ""} » indique que vous n'êtes pas dans sa downline. Vous n'êtes donc plus dans cette équipe.\n\nRien n'est coupé : votre compte, vos clients et votre abonnement continuent${v.plan === "equipe" ? ", au prix Pro à partir de la prochaine échéance" : ""}.\n\nPour rejoindre la bonne équipe, ouvrez le lien d'équipe de votre vraie upline directe.\n\nL'équipe Recharge`);
    return json({ ok: true, removed: true });
  }
  await env.DB.prepare("UPDATE users SET arrival_ok = 1 WHERE id = ?").bind(x.id).run();
  return json({ ok: true });
}
/* Rejoindre avec un code : il faut payer sa part. Seul un compte qui a déjà une part Équipe active (sans équipe) est rattaché directement. */
async function teamJoin(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  let t = code ? await env.DB.prepare("SELECT id, name, owner_id, merged_into FROM teams WHERE code = ?").bind(code).first() : null;
  if (!t) throw new HttpError(404, "Ce lien d'équipe n'est pas valable. Demandez-le à nouveau à la personne qui vous l'a envoyé.");
  if (t.merged_into) t = (await env.DB.prepare("SELECT id, name, owner_id, merged_into FROM teams WHERE id = ?").bind(t.merged_into).first()) || t;   // équipe rattachée : on rejoint le réseau du dessus
  if (u.team_id === t.id) {
    /* Même réseau : la personne passe sous celle dont c'est le lien, si elle le confirme (pas de boucle) */
    const refM = cleanRef(body.ref).length >= 4 ? await env.DB.prepare("SELECT id, team_id, display_name, email FROM users WHERE ref_code = ?").bind(cleanRef(body.ref)).first() : null;
    const me = await env.DB.prepare("SELECT referred_by FROM users WHERE id = ?").bind(u.id).first();
    if (!refM || refM.id === u.id || refM.team_id !== t.id || t.owner_id === u.id || (me && me.referred_by === refM.id)) return json({ ok: true, name: t.name, same: true });
    let x = refM, n = 0;
    while (x && n++ < 60) { const up = await env.DB.prepare("SELECT id, referred_by FROM users WHERE id = ?").bind(x.id).first(); if (!up || !up.referred_by) break; if (up.referred_by === u.id) throw new HttpError(400, `${refM.display_name || refM.email.split("@")[0]} est déjà sous vous : impossible de passer sous elle.`); x = { id: up.referred_by }; }
    const upName = refM.display_name || refM.email.split("@")[0];
    if (body.move !== true) return json({ ok: false, move: true, name: t.name, up: upName });
    await env.DB.prepare("UPDATE users SET referred_by = ?, arrival_ok = NULL WHERE id = ?").bind(refM.id, u.id).run();
    return json({ ok: true, name: t.name, moved: true, up: upName });
  }
  /* Placement : sous la personne dont c'est le lien (si elle est dans ce réseau), sinon sous la tête de réseau */
  const refU = cleanRef(body.ref).length >= 4 ? await env.DB.prepare("SELECT id, team_id FROM users WHERE ref_code = ?").bind(cleanRef(body.ref)).first() : null;
  const upId = refU && refU.id !== u.id && (refU.team_id === t.id || refU.id === t.owner_id) ? refU.id : t.owner_id;
  if (u.team_id) {
    const mine = await env.DB.prepare("SELECT id, name, owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
    if (!mine || mine.owner_id !== u.id) throw new HttpError(409, `Vous faites déjà partie d'une équipe${mine ? " (« " + mine.name + " »)" : ""}. Si votre tête de réseau veut rejoindre « ${t.name} », elle n'a qu'à ouvrir ce même lien.`);
    /* Une tête de réseau rejoint un réseau plus grand, avec toute son équipe : seulement si elle l'accepte (merge: true) */
    if (body.merge !== true) {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE team_id = ?").bind(mine.id).first();
      return json({ ok: false, merge: true, name: t.name, mine: mine.name, count: (n && n.n) || 1 });
    }
    if (upId === u.id) throw new HttpError(400, "Impossible : cela ferait une boucle.");
    const moved = await mergeTeam(env, mine, t.id, upId, u.id);
    return json({ ok: true, merged: true, name: t.name, moved });
  }
  const place = () => env.DB.prepare("UPDATE users SET referred_by = ?, arrival_ok = NULL WHERE id = ? AND referred_by IS NULL").bind(upId, u.id).run();
  /* Déjà abonné (Équipe, Pro, offert…) : on garde son abonnement tel quel et on entre directement dans l'équipe */
  if (isPaid(u)) {
    await env.DB.prepare("UPDATE users SET team_id = ? WHERE id = ?").bind(t.id, u.id).run();
    await place();
    const price = await proToEquipe(env, u, t.name);   // Pro au prix normal ou fondateur : tarif Équipe (moins cher) à l'échéance ; prix réservé : gardé
    return json({ ok: true, name: t.name, price, kept: !price });
  }
  // pas encore abonné : la personne qui l'a fait venir (son lien) ou, à défaut, la tête de réseau devient sa marraine → 1 mois offert pour chacun
  await place();
  return json({ ok: false, pay: true, name: t.name });
}
/* Lien d'équipe ouvert par une nouvelle personne : seulement le nom de l'équipe, pour l'écran d'invitation (rien d'autre) */
async function teamPeek(env, url) {
  const code = String(url.searchParams.get("c") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  let t = code.length >= 4 ? await env.DB.prepare("SELECT name, merged_into, founder, price_month, price_year FROM teams WHERE code = ?").bind(code).first() : null;
  if (t && t.merged_into) t = (await env.DB.prepare("SELECT name, merged_into, founder, price_month, price_year FROM teams WHERE id = ?").bind(t.merged_into).first()) || t;
  if (!t) throw new HttpError(404, "Ce lien d'équipe n'est pas valable. Demandez-le à nouveau à la personne qui vous l'a envoyé.");
  return json({ name: t.name, founder: !!t.founder && founderDateOk(), special: t.price_month || t.price_year ? { month: t.price_month || null, year: t.price_year || null } : null });   // prix du réseau (back-office)   // prix fondateur Équipe : 20 premières équipes
}
/* Créer son équipe quand on paie déjà (Pro, accès offert…) : même prix, rien à payer en plus (prix unique depuis le 10/12/2026) */
/* Depuis le 12/12, une équipe est activée par Recharge (back-office › Équipes). Création par la personne coupée, gardée pour plus tard. */
const TEAM_SELF_CREATE = true;   // 14/12 : chacun peut créer son équipe (30 jours pour réunir 5 personnes qui paient, règle des 5 : teammin.js)
/* Nouvelle équipe : elle garde le prix du réseau de la personne (recommandée par un réseau à prix spécial), sinon prix normal */
async function inheritNetPrice(env, userId, teamId) {
  try { const sp = await netPriceFor(env, { id: userId, team_id: null }, null);
    if (sp) await env.DB.prepare("UPDATE teams SET price_month = ?, price_year = ? WHERE id = ? AND price_month IS NULL AND price_year IS NULL").bind(sp.month, sp.year, teamId).run();
    return sp; } catch (e) { return null; }
}
/* Un abonnement Pro au prix normal ou fondateur qui entre dans une équipe (création ou lien) passe au tarif Équipe,
   moins cher, à la prochaine échéance, sans prorata. Prix réservé (réseau, code privé), accès offert : rien ne change.
   from_pro = 1 : en quittant l'équipe, l'abonnement repasse en Pro au lieu de s'arrêter. */
async function proToEquipe(env, u, teamName) {
  if (!u.stripe_sub || !env.STRIPE_SECRET_KEY || u.plan !== "pro") return null;
  try { const r = await switchPart(env, u, "pro", "equipe");
    if (r) { await stripeApi(env, "POST", `subscriptions/${u.stripe_sub}`, { metadata: { tier: "equipe", team_name: teamName, from_pro: "1" } }); await env.DB.prepare("UPDATE users SET plan = 'equipe', from_pro = 1 WHERE id = ?").bind(u.id).run(); }
    return r;
  } catch (e) { console.error("équipe : passage au tarif Équipe", e && e.message); return null; }
}
async function teamCreateFree(request, env, url) {
  const u = await auth(request, env), body = await readJson(request);
  if (!TEAM_SELF_CREATE) throw new HttpError(403, "Les équipes sont activées par Recharge. Appuyez sur « Je suis responsable d'équipe » : on vous recontacte vite.");
  if (u.team_id) throw new HttpError(409, "Vous faites déjà partie d'une équipe. Les personnes que vous invitez avec votre lien arrivent déjà sous vous.");
  if (!isPaid(u)) return json({ ok: false, pay: true });
  const name = String(body.name || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
  if (name.length < 2) throw new HttpError(400, "Donnez un nom à votre équipe.");
  const id = await createTeam(env, u.id, name);
  const sp = await inheritNetPrice(env, u.id, id);
  /* Abonnement Pro au prix normal (ou fondateur) : il passe au tarif Équipe à la prochaine échéance, sans prorata.
     Prix du réseau, code privé, accès offert : rien ne change. */
  const price = sp ? null : await proToEquipe(env, u, name);
  const t = await env.DB.prepare("SELECT name, code FROM teams WHERE id = ?").bind(id).first();
  return json({ ok: true, name: t.name, code: t.code, link: `${env.APP_ORIGIN || url.origin}/app/?rejoindre=${t.code}`, price, net: sp, min: TIERS.equipe.minSeats || 5 });
}
/* Quitter ou être retiré : la part de ce membre s'arrête aussi, pour qu'il ne paie plus rien */
async function teamLeave(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  // Action sensible (arrête un abonnement) : validation explicite de la personne exigée
  if (body.confirm !== true) throw new HttpError(400, "Confirmez d'abord dans l'appli.");
  if (!u.team_id) return json({ ok: true });
  const t = await env.DB.prepare("SELECT owner_id FROM teams WHERE id = ?").bind(u.team_id).first();
  if (t && t.owner_id === u.id) throw new HttpError(400, "Vous gérez cette équipe : pour l'arrêter, résiliez votre abonnement.");
  /* Abonnement Pro passé en Équipe en entrant : il repasse en Pro et continue, il ne s'arrête pas */
  if (u.plan === "equipe" && u.stripe_sub && env.STRIPE_SECRET_KEY) {
    try { const fp = await env.DB.prepare("SELECT from_pro FROM users WHERE id = ?").bind(u.id).first();
      if (fp && fp.from_pro) {
        await switchPart(env, u, "equipe", "pro");
        await stripeApi(env, "POST", `subscriptions/${u.stripe_sub}`, { metadata: { tier: "pro", team_name: "", from_pro: "" } });
        await env.DB.prepare("UPDATE users SET team_id = NULL, plan = 'pro', from_pro = NULL WHERE id = ?").bind(u.id).run();
        return json({ ok: true, keptPro: true });
      } } catch (e) { console.error("quitter : retour en Pro", e && e.message); }
  }
  if (u.plan === "equipe") { await cancelSub(env, u); await env.DB.prepare("UPDATE users SET team_id = NULL, plan = 'free', stripe_sub = NULL WHERE id = ?").bind(u.id).run(); }
  else await env.DB.prepare("UPDATE users SET team_id = NULL WHERE id = ?").bind(u.id).run();   // abonnement à son nom (Pro, offert…) : il continue
  return json({ ok: true });
}
async function teamRemove(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  if (body.confirm !== true) throw new HttpError(400, "Confirmez d'abord dans l'appli.");   // arrête l'abonnement du membre
  const t = u.team_id ? await env.DB.prepare("SELECT id, owner_id FROM teams WHERE id = ?").bind(u.team_id).first() : null;
  if (!t || t.owner_id !== u.id) throw new HttpError(403, "Seule la tête de réseau peut retirer un membre.");
  const email = String(body.email || "").trim().toLowerCase();
  if (email === u.email) throw new HttpError(400, "Vous ne pouvez pas vous retirer vous-même.");
  const m = await env.DB.prepare("SELECT id, plan, stripe_sub FROM users WHERE team_id = ? AND email = ? AND id != ?").bind(t.id, email, u.id).first();
  if (!m) return json({ ok: true });
  if (m.plan === "equipe") { await cancelSub(env, m); await env.DB.prepare("UPDATE users SET team_id = NULL, plan = 'free', stripe_sub = NULL WHERE id = ?").bind(m.id).run(); }
  else await env.DB.prepare("UPDATE users SET team_id = NULL WHERE id = ?").bind(m.id).run();
  return json({ ok: true });
}
async function billingConfirm(request, env) {
  const body = await readJson(request);
  const id = String(body.id || "");
  if (await env.DB.prepare("SELECT id FROM checkout_used WHERE id = ?").bind(id).first())
    throw new HttpError(400, "Ce paiement a déjà servi à vous connecter. Sur un autre téléphone, connectez-vous avec votre email.");
  const c = await confirm(env, id);
  // Le compte : celui de la vendeuse connectée au moment du paiement, sinon celui de cet email (créé au besoin)
  let user = c.userId ? await env.DB.prepare("SELECT id, email, plan, created_at FROM users WHERE id = ?").bind(c.userId).first() : null;
  if (!user) user = await env.DB.prepare("SELECT id, email, plan, created_at FROM users WHERE email = ?").bind(c.email).first();
  let isNew = false;
  if (!user) {
    user = { id: crypto.randomUUID(), email: c.email, created_at: now() };
    await env.DB.prepare("INSERT INTO users (id, email, plan, created_at, last_seen_at) VALUES (?, ?, 'recharge', ?, ?)").bind(user.id, user.email, user.created_at, now()).run();
    isNew = true;
    if (c.refCode) await attachReferrer(env, user.id, c.refCode);   // invitée venue avec un lien de parrainage
  }
  if (c.privateCode && !isNew && await codeAlreadyUsed(env, user.id)) {
    try { await toNormalPrice(env, c.sub, c.tier); } catch (e) { console.error("code déjà utilisé : prix normal", e && e.message); }
  }
  if (c.privateCode) await env.DB.prepare("UPDATE users SET code_used = ? WHERE id = ?").bind(c.privateCode, user.id).run();
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET plan = ?, tier = ?, founder = ?, stripe_customer = ?, stripe_sub = ?, plan_checked_at = ?, ref_pending = MAX(0, ref_pending - ?), trial_end = ?, trial_reminded_at = NULL WHERE id = ?").bind(c.tier, c.tier, c.founder ? 1 : 0, c.customer, c.sub, now(), c.refMonths || 0, c.trialEnd || null, user.id),
    env.DB.prepare("INSERT INTO checkout_used (id, used_at) VALUES (?, ?)").bind(id, now()),
    ...(c.privateCode ? [env.DB.prepare("UPDATE private_codes SET uses = uses + 1 WHERE code = ?").bind(c.privateCode)] : []),
    // Prix fondateur : garanti 12 mois à partir de la souscription (email d'information 30 jours avant la fin)
    env.DB.prepare("UPDATE users SET founder_since = CASE WHEN ? = 1 THEN COALESCE(founder_since, ?) ELSE founder_since END, founder_period = CASE WHEN ? = 1 THEN ? ELSE founder_period END, cancel_requested_at = NULL, cancel_effective_at = NULL WHERE id = ?")
      .bind(c.founder ? 1 : 0, now(), c.founder ? 1 : 0, c.interval || "month", user.id)
  ]);
  // 1er mois à 1 € : facturé une seule fois, juste après le paiement (l'abonnement, lui, démarre dans 30 jours)
  if (c.firstEuro) {
    try { const up = await env.DB.prepare("UPDATE users SET trial_fee_at = ? WHERE id = ? AND trial_fee_at IS NULL").bind(now(), user.id).run();
      if (up.meta && up.meta.changes) await chargeFirstEuro(env, c.customer, c.sub); } catch (e) { console.error("1er mois à 1 €", e && e.message); }
  }
  let teamId = null, newTeam = false;
  if (c.tier === "equipe" && c.teamCode) {
    const t = await env.DB.prepare("SELECT id, owner_id, merged_into FROM teams WHERE code = ?").bind(c.teamCode).first();
    if (t && t.merged_into) {   // équipe rattachée à un autre réseau : on rejoint le parent, sous la responsable de l'équipe d'origine
      teamId = t.merged_into; await env.DB.prepare("UPDATE users SET team_id = ? WHERE id = ?").bind(teamId, user.id).run();
      if (t.owner_id !== user.id) await env.DB.prepare("UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL").bind(t.owner_id, user.id).run();
    } else if (t) { teamId = t.id; await env.DB.prepare("UPDATE users SET team_id = ? WHERE id = ?").bind(t.id, user.id).run(); await attachTeamOwner(env, user.id, t.id); }
  } else if (c.tier === "equipe" && TEAM_SELF_CREATE) { teamId = await createTeam(env, user.id, c.teamName); newTeam = true; await inheritNetPrice(env, user.id, teamId); }
  // Code privé rattaché à un groupe : la personne arrive sous le bon responsable (ex. Team Aura)
  if (c.privateCode && teamId) { try { const pc = await env.DB.prepare("SELECT team_id, under_id FROM private_codes WHERE code = ?").bind(c.privateCode).first();
    if (pc && pc.team_id === teamId && pc.under_id && pc.under_id !== user.id) await env.DB.prepare("UPDATE users SET referred_by = ? WHERE id = ?").bind(pc.under_id, user.id).run(); } catch (e) { console.error("code groupe", e && e.message); } }
  user = { ...user, plan: c.tier, stripe_customer: c.customer, founder: c.founder, team_id: teamId };
  /* Nouvelle équipe créée au paiement : son lien est donné tout de suite (écran de bienvenue et email de bienvenue) */
  let teamOut = null;
  if (newTeam && teamId) { try { const tt = await env.DB.prepare("SELECT name, code FROM teams WHERE id = ?").bind(teamId).first();
    if (tt) teamOut = { name: tt.name, code: tt.code, link: `${sameOrigin(env, new URL(request.url))}/app/?rejoindre=${tt.code}`, freeAt: LEAD_FREE_AT }; } catch (e) { console.error("équipe : lien", e && e.message); } }
  // Options cochées au paiement (ex. séance de démarrage) : gardées sur le compte, et Valentin est prévenu (ADMIN_EMAILS) pour la planifier
  if (c.addons && c.addons.length) {
    await env.DB.prepare("UPDATE users SET addons = ?, addons_at = ? WHERE id = ?").bind(c.addons.join(","), now(), user.id).run().catch(e => console.error("options", e && e.message));
    const admins = String(env.ADMIN_EMAILS || "").split(",").map(x => x.trim()).filter(Boolean);
    if (env.RESEND_API_KEY && admins.length) {
      const names = c.addons.map(k => (PRICING.addons[k] || {}).name || k).join(", ");
      try { await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: admins, subject: `Recharge · ${names} à planifier`, text: `${user.email} vient de payer : ${names}.\nRépondez-lui pour fixer le rendez-vous.\n\nRetrouvez la liste dans le back-office.` }) }); } catch (e) { console.error("options : email", e && e.message); }
    }
  }
  if (env.RESEND_API_KEY) {
    try {
      const mail = welcomeEmail({ endMs: c.trialEnd, amount: c.amount, interval: c.interval, tierName: (TIERS[c.tier] || {}).name || "Pro", origin: sameOrigin(env, new URL(request.url)), team: teamOut });
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [user.email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: mail.subject, html: mail.html, text: mail.text }) });
      if (!r.ok) console.error("bienvenue : Resend", r.status);
    } catch (e) { console.error("bienvenue", e && e.message); }
  }
  return json({ ...(await openSession(env, user, isNew)), trialEnd: c.trialEnd, addons: c.addons || [], team: teamOut || undefined });
}
async function billingPause(request, env) {
  const u = await auth(request, env), body = await readJson(request);
  if (body.confirm !== true) throw new HttpError(400, "Confirmation manquante.");
  const row = await env.DB.prepare("SELECT paused_until FROM users WHERE id = ?").bind(u.id).first();
  const until = await pauseSub(env, u, row && row.paused_until ? row.paused_until - 30 * 864e5 : 0);
  await env.DB.prepare("UPDATE users SET paused_until = ? WHERE id = ?").bind(until, u.id).run();
  return json({ ok: true, until });
}
/* L'email du matin : le compte connecté le coupe ou le remet (il est actif par défaut pour les abonnés) */
async function digestPref(request, env, m) {
  const u = await auth(request, env);
  if (m === "POST") { const body = await readJson(request); await env.DB.prepare("UPDATE users SET digest_off = ? WHERE id = ?").bind(body.on ? null : 1, u.id).run(); }
  const r = await env.DB.prepare("SELECT digest_off FROM users WHERE id = ?").bind(u.id).first();
  return json({ on: !(r && r.digest_off) });
}
/* ---------- Résiliation en ligne (obligation légale) : récapitulatif, confirmation, email avec la date de fin ---------- */
async function subInfo(env, u) {
  if (!u.stripe_sub || !env.STRIPE_SECRET_KEY) return null;
  const sub = await stripeApi(env, "GET", `subscriptions/${u.stripe_sub}`);
  const price = sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price;
  const trialing = sub.status === "trialing";
  const endMs = (trialing && sub.trial_end ? sub.trial_end : sub.current_period_end || sub.cancel_at || 0) * 1000;
  return { sub, tierName: (TIERS[u.tier] || TIERS.pro).name, amount: netAmountOf(sub, price), interval: price && price.recurring ? price.recurring.interval : "month",
    status: sub.status, trialing, endMs, cancelAtPeriodEnd: !!(sub.cancel_at_period_end || sub.cancel_at), active: ["active", "trialing", "past_due"].includes(sub.status) };
}
async function billingStatus(request, env) {
  const u = await auth(request, env);
  const i = await subInfo(env, u);
  if (!i) return json({ sub: null, plan: u.plan });
  const { sub, ...pub } = i;
  return json({ sub: pub, plan: u.plan });
}
async function billingCancel(request, env, url) {
  const u = await auth(request, env), body = await readJson(request);
  if (body.confirm !== true) throw new HttpError(400, "Confirmation manquante.");
  const i = await subInfo(env, u);
  if (!i || !i.active) throw new HttpError(400, "Aucun abonnement en cours sur ce compte.");
  // Fin à la date d'échéance (ou à la fin de l'essai) : aucun autre prélèvement, l'accès reste ouvert jusque-là
  if (!i.cancelAtPeriodEnd) await stripeApi(env, "POST", `subscriptions/${u.stripe_sub}`, { cancel_at_period_end: "true" });
  await env.DB.prepare("UPDATE users SET cancel_requested_at = ?, cancel_effective_at = ?, plan_checked_at = NULL WHERE id = ?").bind(now(), i.endMs || null, u.id).run();
  if (env.RESEND_API_KEY) {
    try {
      const mail = cancelEmail({ tierName: i.tierName, endMs: i.endMs, origin: sameOrigin(env, url) });
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [u.email], reply_to: env.EMAIL_REPLY_TO || undefined, subject: mail.subject, html: mail.html, text: mail.text }) });
      if (!r.ok) console.error("résiliation : Resend", r.status);
    } catch (e) { console.error("résiliation", e && e.message); }
  }
  return json({ ok: true, endMs: i.endMs, tierName: i.tierName, emailed: !!env.RESEND_API_KEY });
}
async function billingPortal(request, env, url) {
  const u = await auth(request, env);
  return json({ url: await portal(env, sameOrigin(env, url), u) });
}
