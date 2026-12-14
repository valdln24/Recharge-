// Recharge · recommandation à 25 % (12/12/2026).
// Règle unique : un abonné touche 25 % du montant réellement payé (TTC) par chaque personne qu'il a recommandée, chaque mois,
// tant qu'elle reste abonnée. Un seul niveau. Les gains réduisent d'abord son abonnement (crédit Stripe sur sa facture),
// ce qui dépasse passe « à verser » (versement manuel depuis le back-office, dès 20 €).
// La personne qui touche (users.rec_by) est fixée au premier paiement de la personne recommandée, puis ne change plus
// (déplacer quelqu'un dans l'organigramme ne la change pas ; seul le back-office peut la changer).
// Statuts : en_attente → applique_abonnement | a_verser → verse ; annule (remboursement, litige, ou bénéficiaire sans abonnement 30 jours).
// Aucun secret ici : STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET et IBAN_KEY sont des secrets Cloudflare.
import { PRICING, stripe } from "./billing.js";
import { mail } from "./leadfree.js";

const REC = PRICING.recommendation || {};
export const RATE = REC.rate || 0.25;
export const MIN_PAYOUT = REC.minPayout || 2000;
const PENDING_DAYS = REC.pendingDays || 30;
const PAID = ["recharge", "fondatrice", "equipe", "starter", "pro", "essentiel", "offert"];
export const isActive = u => !!u && PAID.includes(u.plan) && !(u.pay_status && ["unpaid", "incomplete"].includes(u.pay_status));
const MONTH = 30.44 * 864e5;
/* Pas de 25 % sur un abonnement à prix réservé (prix d'un réseau, ex. 4,90 €, ou code privé) : marge trop fine (14/12/2026).
   Repéré par la marque posée au paiement (reserved / private_code), ou, pour les abonnements plus anciens,
   par un prix de base plus bas que le plus petit prix normal de l'année ou du mois. */
const LOWEST = iv => Math.min(...Object.values(PRICING.tiers || {}).map(t => t[iv]).filter(x => x > 0));
export function reservedPrice(inv, line, interval) {
  const md = Object.assign({}, inv.subscription_details && inv.subscription_details.metadata, line && line.metadata);
  if (md.reserved === "1" || md.reserved === 1 || (md.private_code && String(md.private_code).length)) return true;
  const ua = line && line.price && line.price.unit_amount;
  return ua > 0 && ua < LOWEST(interval === "year" ? "year" : "month");
}
const uid = () => crypto.randomUUID();

/* 25 % du montant payé, arrondi au centime. À l'année : réparti en 12 parts (une par mois), le reste des centimes sur la dernière. */
export function splitGain(amountPaid, interval) {
  const total = Math.round((+amountPaid || 0) * RATE);
  if (!(total > 0)) return [];
  if (interval !== "year") return [{ part: 0, montant: total, offset: 0 }];
  const base = Math.floor(total / 12), out = [];
  for (let i = 0; i < 12; i++) out.push({ part: i, montant: i === 11 ? total - base * 11 : base, offset: i });
  return out;
}

/* Fixer une seule fois qui touche sur cette personne : la personne qui l'a recommandée (jamais elle-même) */
export async function lockBeneficiary(db, user) {
  if (user.rec_by) return user.rec_by === user.id ? null : user.rec_by;
  if (!user.referred_by || user.referred_by === user.id) return null;
  await db.prepare("UPDATE users SET rec_by = ? WHERE id = ? AND rec_by IS NULL").bind(user.referred_by, user.id).run();
  const r = await db.prepare("SELECT rec_by FROM users WHERE id = ?").bind(user.id).first();
  return r && r.rec_by && r.rec_by !== user.id ? r.rec_by : null;
}

/* Facture payée (webhook invoice.paid) d'une personne recommandée → lignes de gain */
export async function onInvoicePaid(env, inv, opts = {}) {
  const db = env.DB, now = opts.now || Date.now();
  if (!inv || !(inv.amount_paid > 0) || !inv.customer) return { skip: "rien de payé" };
  const ref = await db.prepare("SELECT id, email, plan, referred_by, rec_by, stripe_customer, card_fp FROM users WHERE stripe_customer = ?").bind(inv.customer).first();
  if (!ref) return { skip: "client inconnu" };
  const fp = opts.fingerprint || null;
  if (fp && fp !== ref.card_fp) await db.prepare("UPDATE users SET card_fp = ? WHERE id = ?").bind(fp, ref.id).run();
  const benId = await lockBeneficiary(db, ref);
  if (!benId) return { skip: "pas de personne qui recommande" };
  const ben = await db.prepare("SELECT id, email, plan, pay_status, stripe_customer, card_fp, display_name FROM users WHERE id = ?").bind(benId).first();
  if (!ben) return { skip: "bénéficiaire introuvable" };
  // Auto-recommandation interdite : même compte Stripe, même email, même carte
  if ((ben.stripe_customer && ben.stripe_customer === ref.stripe_customer) || (ben.email && ben.email === ref.email) || (fp && ben.card_fp && fp === ben.card_fp)) return { skip: "auto-recommandation" };
  const line = inv.lines && inv.lines.data && inv.lines.data.find(l => l.price && l.price.recurring) || (inv.lines && inv.lines.data && inv.lines.data[0]);
  const interval = line && line.price && line.price.recurring && line.price.recurring.interval === "year" ? "year" : "month";
  if (reservedPrice(inv, line, interval)) return { skip: "prix réservé : pas de recommandation" };
  const parts = splitGain(inv.amount_paid, interval);
  const before = await db.prepare("SELECT COUNT(*) AS n FROM gains WHERE personne_recommandee_id = ?").bind(ref.id).first();
  const active = isActive(ben);
  let made = 0;
  for (const p of parts) {
    const r = await db.prepare("INSERT OR IGNORE INTO gains (id, beneficiaire_id, personne_recommandee_id, invoice_id, part, charge_id, montant, statut, available_at, created_at, updated_at, pending_since) VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente', ?, ?, ?, ?)")
      .bind(uid(), ben.id, ref.id, inv.id, p.part, inv.charge || null, p.montant, Math.round(now + p.offset * MONTH), now, now, active ? null : now).run();
    if (r.meta && r.meta.changes) made++;
  }
  if (made && !((before && before.n) || 0) && !opts.noMail) {
    const total = parts.reduce((t, p) => t + p.montant, 0);
    await mail(env, ben.email, "Une personne que vous avez recommandée vient de payer Recharge", [
      `Bonne nouvelle : une personne que vous avez recommandée a payé son premier mois.`,
      `Vous touchez ${eurTxt(total)}${interval === "year" ? ", réparti sur 12 mois" : ""}, et 25 % de ce qu'elle paiera chaque mois, tant qu'elle reste abonnée.`,
      active ? `Vos gains réduisent d'abord votre abonnement ; ce qui dépasse vous est versé.` : `Pour toucher vos gains, il faut un abonnement actif : sans abonnement, ils sont gardés 30 jours.`]);
  }
  return { made, beneficiary: ben.id };
}
const eurTxt = c => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + " €";

/* Facture brouillon du bénéficiaire (webhook invoice.created) : crédit = min(gains disponibles, montant de la facture). Le reste passe à verser. */
export async function onInvoiceCreated(env, inv, opts = {}) {
  const db = env.DB, now = opts.now || Date.now();
  if (!inv || inv.status !== "draft" || !inv.customer || !inv.subscription) return { skip: "pas une facture d'abonnement en brouillon" };
  const ben = await db.prepare("SELECT id, plan, pay_status FROM users WHERE stripe_customer = ?").bind(inv.customer).first();
  if (!ben || !isActive(ben)) return { skip: "bénéficiaire sans abonnement actif" };
  const rows = ((await db.prepare("SELECT id, montant FROM gains WHERE beneficiaire_id = ? AND statut = 'en_attente' AND available_at <= ? ORDER BY available_at, created_at").bind(ben.id, now).all()).results) || [];
  const avail = rows.reduce((t, r) => t + r.montant, 0);
  const credit = Math.min(avail, Math.max(0, inv.total || inv.amount_due || 0));
  if (credit > 0 && !opts.dry) await stripe(env, "POST", `customers/${inv.customer}/balance_transactions`, { amount: -credit, currency: "eur", description: "Recharge · gains de recommandation", metadata: { invoice: inv.id } });
  let left = credit;
  for (const r of rows) {
    if (left >= r.montant) { await db.prepare("UPDATE gains SET statut = 'applique_abonnement', applied_invoice = ?, updated_at = ? WHERE id = ?").bind(inv.id, now, r.id).run(); left -= r.montant; continue; }
    if (left > 0) {   // gain utilisé en partie : on le coupe en deux (la partie utilisée, le reste à verser)
      await db.prepare("UPDATE gains SET montant = ?, statut = 'applique_abonnement', applied_invoice = ?, updated_at = ? WHERE id = ?").bind(left, inv.id, now, r.id).run();
      const g = await db.prepare("SELECT * FROM gains WHERE id = ?").bind(r.id).first();
      await db.prepare("INSERT INTO gains (id, beneficiaire_id, personne_recommandee_id, invoice_id, part, charge_id, montant, statut, available_at, created_at, updated_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, 'a_verser', ?, ?, ?, 'reste')")
        .bind(uid(), g.beneficiaire_id, g.personne_recommandee_id, g.invoice_id, 100 + g.part + Math.floor(Math.random() * 1e6), g.charge_id, r.montant - left, g.available_at, now, now).run();
      left = 0; continue;
    }
    await db.prepare("UPDATE gains SET statut = 'a_verser', updated_at = ? WHERE id = ?").bind(now, r.id).run();
  }
  return { credit, toPay: avail - credit };
}

/* Remboursement ou litige : on annule les gains de ce paiement. Déjà déduit de l'abonnement : on reprend le crédit. Déjà versé : signalé au back-office. */
export async function onRefund(env, { chargeId, invoiceId }, opts = {}) {
  const db = env.DB, now = opts.now || Date.now();
  const rows = ((await db.prepare("SELECT g.id, g.statut, g.montant, u.stripe_customer FROM gains g LEFT JOIN users u ON u.id = g.beneficiaire_id WHERE (g.charge_id = ? OR g.invoice_id = ?) AND g.statut NOT IN ('annule')").bind(chargeId || "-", invoiceId || "-").all()).results) || [];
  let cancelled = 0, reclaimed = 0, flagged = 0;
  for (const r of rows) {
    if (r.statut === "verse") { await db.prepare("UPDATE gains SET note = 'remboursé après versement', updated_at = ? WHERE id = ?").bind(now, r.id).run(); flagged++; continue; }
    if (r.statut === "applique_abonnement" && r.stripe_customer && !opts.dry) { await stripe(env, "POST", `customers/${r.stripe_customer}/balance_transactions`, { amount: r.montant, currency: "eur", description: "Recharge · gain annulé (remboursement)" }); reclaimed += r.montant; }
    await db.prepare("UPDATE gains SET statut = 'annule', note = 'remboursement ou litige', updated_at = ? WHERE id = ?").bind(now, r.id).run(); cancelled++;
  }
  return { cancelled, reclaimed, flagged };
}

/* Chaque jour : gains d'un bénéficiaire sans abonnement depuis 30 jours → annulés ; accès offert (pas de facture) → à verser */
export async function gainsSweep(env, opts = {}) {
  const db = env.DB, now = opts.now || Date.now(), out = { cancelled: 0, toPay: 0 };
  if (!db) return out;
  const bens = ((await db.prepare("SELECT DISTINCT u.id, u.plan, u.pay_status, u.stripe_sub FROM gains g JOIN users u ON u.id = g.beneficiaire_id WHERE g.statut = 'en_attente'").all()).results) || [];
  for (const b of bens) {
    if (!isActive(b)) {
      await db.prepare("UPDATE gains SET pending_since = ? WHERE beneficiaire_id = ? AND statut = 'en_attente' AND pending_since IS NULL").bind(now, b.id).run();
      const r = await db.prepare("UPDATE gains SET statut = 'annule', note = 'pas d''abonnement actif pendant 30 jours', updated_at = ? WHERE beneficiaire_id = ? AND statut = 'en_attente' AND pending_since <= ?").bind(now, b.id, now - PENDING_DAYS * 864e5).run();
      out.cancelled += (r.meta && r.meta.changes) || 0;
    } else {
      await db.prepare("UPDATE gains SET pending_since = NULL WHERE beneficiaire_id = ? AND statut = 'en_attente'").bind(b.id).run();
      if (!b.stripe_sub || b.plan === "offert") {   // pas de facture à réduire : tout passe à verser
        const r = await db.prepare("UPDATE gains SET statut = 'a_verser', updated_at = ? WHERE beneficiaire_id = ? AND statut = 'en_attente' AND available_at <= ?").bind(now, b.id, now).run();
        out.toPay += (r.meta && r.meta.changes) || 0;
      }
    }
  }
  return out;
}

/* Résumé pour l'onglet « Recommander » */
export async function recSummary(env, u, opts = {}) {
  const db = env.DB, now = opts.now || Date.now(), m0 = new Date(now); m0.setUTCDate(1); m0.setUTCHours(0, 0, 0, 0);
  const sum = async (where, ...b) => ((await db.prepare(`SELECT COALESCE(SUM(montant), 0) AS s FROM gains WHERE beneficiaire_id = ? AND ${where}`).bind(u.id, ...b).first()) || {}).s || 0;
  const month = await sum("statut != 'annule' AND available_at >= ? AND available_at <= ?", m0.getTime(), now);
  const pending = await sum("statut = 'en_attente'");
  const toPay = await sum("statut = 'a_verser'");
  const paidOut = await sum("statut = 'verse'");
  const people = ((await db.prepare("SELECT id, plan, created_at, display_name, email FROM users WHERE rec_by = ? OR (rec_by IS NULL AND referred_by = ?)").bind(u.id, u.id).all()).results) || [];
  const history = ((await db.prepare("SELECT montant, statut, available_at, created_at FROM gains WHERE beneficiaire_id = ? ORDER BY created_at DESC LIMIT 30").bind(u.id).all()).results) || [];
  return { month, pending, toPay, paidOut, people: people.map(p => ({ name: p.display_name || String(p.email || "").split("@")[0], active: isActive(p), since: p.created_at })), history };
}

/* Webhook Stripe : signature vérifiée (en-tête Stripe-Signature, secret STRIPE_WEBHOOK_SECRET), 5 minutes de tolérance */
export async function verifyStripeSig(secret, payload, header, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(",").map(x => x.split("=")).filter(x => x.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header).split(",").filter(x => x.trim().startsWith("v1=")).map(x => x.trim().slice(3));
  const t = +parts.t; if (!t || Math.abs(now / 1000 - t) > 300 || !sigs.length) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = [...mac].map(b => b.toString(16).padStart(2, "0")).join("");
  return sigs.some(s => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}
export async function stripeWebhook(env, request) {
  const payload = await request.text();
  if (!(await verifyStripeSig(env.STRIPE_WEBHOOK_SECRET, payload, request.headers.get("Stripe-Signature")))) return new Response("signature invalide", { status: 400 });
  let ev; try { ev = JSON.parse(payload); } catch { return new Response("json", { status: 400 }); }
  const o = ev.data && ev.data.object || {};
  try {
    if (ev.type === "invoice.paid") {
      let fingerprint = null;
      if (o.charge && env.STRIPE_SECRET_KEY) { try { const ch = await stripe(env, "GET", `charges/${o.charge}`); fingerprint = ch.payment_method_details && ch.payment_method_details.card && ch.payment_method_details.card.fingerprint || null; } catch { /* sans empreinte */ } }
      await onInvoicePaid(env, o, { fingerprint });
    } else if (ev.type === "invoice.created") await onInvoiceCreated(env, o);
    else if (ev.type === "charge.refunded") await onRefund(env, { chargeId: o.id, invoiceId: o.invoice });
    else if (ev.type === "charge.dispute.created") await onRefund(env, { chargeId: o.charge, invoiceId: null });
  } catch (e) { console.error("webhook", ev.type, e && e.message); return new Response("erreur", { status: 500 }); }   // Stripe réessaiera
  return new Response("ok");
}

/* IBAN : vérifié (clé ISO 13616), chiffré AES-GCM avec le secret IBAN_KEY (32 octets en base64), jamais réaffiché en entier */
export function ibanOk(raw) {
  const s = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return null;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let m = 0; for (const d of r) m = (m * 10 + +d) % 97;
  return m === 1 ? s : null;
}
async function ibanKey(env) {
  if (!env.IBAN_KEY) return null;
  const raw = Uint8Array.from(atob(env.IBAN_KEY), c => c.charCodeAt(0));
  if (raw.length !== 32) return null;
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function ibanEncrypt(env, iban) {
  const key = await ibanKey(env); if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(iban)));
  const b = new Uint8Array(12 + ct.length); b.set(iv); b.set(ct, 12);
  return btoa(String.fromCharCode(...b));
}
export async function ibanDecrypt(env, enc) {
  const key = await ibanKey(env); if (!key || !enc) return null;
  const b = Uint8Array.from(atob(enc), c => c.charCodeAt(0));
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, key, b.slice(12))); } catch { return null; }
}
