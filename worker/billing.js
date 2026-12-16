// Recharge · l'abonnement (Stripe).
// - Paiement sur la page sécurisée de Stripe (Checkout) : Recharge ne voit jamais la carte bancaire.
// - Après le paiement, la vendeuse est connectée directement (son compte = l'email donné à Stripe).
// - « Gérer mon abonnement » ouvre l'espace client Stripe (changer de carte, factures) ;
//   « Résilier mon abonnement » se fait dans l'appli en 2 étapes (récapitulatif, confirmation) et envoie un email.
// - Prix fondateur : prix normal + une réduction Stripe limitée à 12 mois. Au 13e mois, Stripe facture
//   tout seul le prix en vigueur (email d'information 30 jours avant, worker/reminders.js).
// - Le statut est revérifié chez Stripe au plus toutes les 12 h : pas de webhook à configurer.
//   Paiement échoué (past_due, unpaid) : gardé dans users.pay_status, l'appli affiche « Mettre à jour ma carte ».
// Aucun secret ici : STRIPE_SECRET_KEY est un secret Cloudflare (Variables et secrets).

/* Les offres : lues dans la SOURCE UNIQUE public/pricing.json (montants TTC en centimes). Aucun prix écrit ici. */
import PRICING from "../public/pricing.json";
export { PRICING };
export const TIERS = Object.fromEntries(Object.entries(PRICING.tiers).map(([k, t]) => [k, {
  name: t.name, month: t.month, year: t.year, founderMonth: t.founderMonth, founderYear: t.founderYear, viaLink: !!t.viaLink,
  ambassadorMonth: t.ambassadorMonth, ambassadorYear: t.ambassadorYear,
  perPerson: !!t.perPerson, minSeats: t.minSeats || undefined
}]));
/* Offres plus vendues (Starter) : reconnues pour les abonnés déjà en cours, jamais proposées aux nouveaux */
export const LEGACY_TIERS = Object.fromEntries(Object.entries(PRICING.legacyTiers || {}).filter(([k]) => !k.startsWith("_")));
export const EXTRA_SEAT = { month: TIERS.equipe.month, year: TIERS.equipe.year };
export const FOUNDER_SLOTS = PRICING.founder.slots;
/* L'offre fondateur s'arrête à la première limite atteinte : les N premiers abonnés payants, ou la date de fin (incluse, heure de Paris) */
export const FOUNDER_UNTIL_MS = Date.parse(PRICING.founder.until + "T23:59:59+01:00");
export const founderDateOk = (now = Date.now()) => now <= FOUNDER_UNTIL_MS;
export const MAX_SEATS = 60;
export const TIER_KEYS = Object.keys(TIERS);
const TRIAL_DAYS = PRICING.trialDays || 0;   // défaut ; la vraie valeur vient du back-office (app_settings trial_days, index.js saleSettings)
/* 1er mois à 1 € (pricing.json firstMonth) : au mois, Essentiel et Pro, sans recommandation ni lien d'équipe */
export const FIRST = PRICING.firstMonth || null;
export const firstMonthOk = offer => !!(FIRST && offer.period === "month" && FIRST.tiers.includes(offer.tier) && !offer.special && !offer.teamCode);   // 0 depuis le 09/12/2026 : on paie dès le 1er jour (les mois offerts du parrainage restent)
/* Options à cocher au paiement (pricing.json addons) : une option sans prix reste cachée et refusée ici */
export const ADDONS = Object.fromEntries(Object.entries(PRICING.addons || {}).filter(([k, a]) => !k.startsWith("_") && a && a.price > 0));
const RECHECK = 12 * 3600 * 1000;
const ACTIVE = ["active", "trialing", "past_due"];

class BillingError extends Error { constructor(status, message) { super(message); this.status = status; } }
export { BillingError };

/* Paramètres au format attendu par Stripe : line_items[0][price_data][currency]=eur … */
function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v, key, out); else out.append(key, String(v));
  }
  return out;
}
export async function stripe(env, method, path, params) {
  if (!env.STRIPE_SECRET_KEY) throw new BillingError(503, "Le paiement n'est pas encore activé.");
  const base = env.STRIPE_API_BASE || "https://api.stripe.com";
  const q = method === "GET" && params ? "?" + form(params) : "";
  const r = await fetch(`${base}/v1/${path}${q}`, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": "2024-06-20" },
    body: method === "GET" ? undefined : form(params || {})
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("Stripe", path, r.status, data.error && data.error.message); throw new BillingError(502, "Le paiement ne répond pas pour le moment. Réessayez dans un instant."); }
  return data;
}

/* 1. Ouvrir la page de paiement */
export async function checkout(env, origin, offer, user, ref = {}) {
  const t = TIERS[offer.tier], period = offer.period === "year" ? "year" : "month";
  if (!t) throw new BillingError(400, "Offre inconnue.");
  const sp = offer.special && offer.special[period];   // prix spécial d'équipe (back-office)
  const amount = sp || t[period];   // sinon toujours le prix normal : le prix fondateur passe par une réduction limitée à 12 mois
  const bonusDays = (ref.invited ? inviteeDays() : 0) + 30 * (ref.refMonths || 0);   // 15/12 : plus de 1er mois offert à la personne invitée (pricing.json referral.inviteeDays = 0)
  const oneEuro = !bonusDays && !(user && user.stripe_sub) && firstMonthOk({ ...offer, period });   // 1er mois à 1 € (sinon : mois offert d'une recommandation)
  const trial = sp || offer.exit ? 0 : Math.max(0, Math.min(60, +offer.trialDays || 0));   // 16/12 : jours offerts (réglés au back-office) ; jamais pour un prix réservé ni l'offre de départ
  const coupon = sp ? null : offer.exit ? await exitCoupon(env) : offer.ambassador ? await ambassadorCoupon(env, offer.tier, period, offer.founderToo) : offer.founder ? await founderCoupon(env, offer.tier, period, oneEuro || bonusDays > 0 || trial > 0 ? 1 : 0) : null;
  const team = offer.tier === "equipe" ? (offer.teamName ? ` · ma part (équipe « ${offer.teamName} »)` : " · ma part") : "";
  const label = `Recharge ${t.name}${team}${sp ? (offer.privateCode ? " · prix privé" : " · prix spécial équipe") : offer.ambassador ? " · prix Ambassadeur" : offer.exit ? " · offre de bienvenue" : offer.founder ? " · prix fondateur" : ""}`;
  const items = { 0: { quantity: 1, price_data: { currency: "eur", unit_amount: amount, recurring: { interval: period }, product_data: { name: label } } } };
  // Options cochées (une seule fois, sur la première facture) : prix lu dans pricing.json, jamais envoyé par l'appli
  const addons = (Array.isArray(offer.addons) ? offer.addons : []).filter((k, i, a) => ADDONS[k] && a.indexOf(k) === i);
  addons.forEach((k, i) => { items[i + 1] = { quantity: 1, price_data: { currency: "eur", unit_amount: ADDONS[k].price, product_data: { name: `Recharge · ${ADDONS[k].name}` } } }; });
  // team_code : l'équipe à rejoindre (filleul) ; team_name seul : l'équipe à créer (tête de réseau)
  const meta = { private_code: offer.privateCode || "", tier: offer.tier, founder: offer.founder ? 1 : 0, team_name: offer.teamName || "", team_code: offer.teamCode || "", cgv_version: offer.cgv || "", cgv_accepted_at: offer.cgv ? new Date().toISOString() : "", ref_code: offer.refCode || "", addons: addons.join(","), first_euro: 0, reserved: offer.special ? 1 : 0, exit_offer: offer.exit ? 1 : 0, trial_days: trial };   // reserved : prix du réseau ou code privé → pas de 25 % (gains.js)
  // Pas d'essai gratuit : on paie dès le 1er jour. Seuls les mois offerts du parrainage décalent le 1er prélèvement :
  // +30 jours pour une invitée, +30 jours par mois gagné en tant que marraine
  if (oneEuro) meta.first_euro = 1;
  const days = trial + bonusDays + (oneEuro ? FIRST.days : 0);
  const s = await stripe(env, "POST", "checkout/sessions", {
    mode: "subscription",
    locale: "fr",
    line_items: items,
    subscription_data: { trial_period_days: user && user.stripe_sub || !days ? undefined : days, metadata: { ref_months: ref.refMonths || 0, ...meta } },
    metadata: meta,
    // Stripe n'accepte pas une réduction et des codes promo dans le même paiement : le prix fondateur passe avant
    discounts: coupon ? { 0: { coupon } } : undefined,
    allow_promotion_codes: coupon ? undefined : "true",
    customer: user && user.stripe_customer ? user.stripe_customer : undefined,
    customer_email: user && !user.stripe_customer ? user.email : undefined,
    client_reference_id: user ? user.id : undefined,
    success_url: `${origin}/app/?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/app/#abonnement`
  });
  return s.url;
}

/* Montant réellement prélevé : prix de l'offre moins la réduction en cours (prix fondateur) */
export function netAmount(sub, price) {
  const base = price && price.unit_amount || 0;
  const disc = (sub && sub.discount) || (sub && Array.isArray(sub.discounts) && typeof sub.discounts[0] === "object" ? sub.discounts[0] : null);
  const off = disc && disc.coupon ? (disc.coupon.amount_off || Math.round(base * (disc.coupon.percent_off || 0) / 100)) : 0;
  return Math.max(0, base - off);
}

/* La réduction « prix fondateur » d'une offre : créée une seule fois chez Stripe (identifiant fixe), puis réutilisée.
   Au mois : réduction répétée 12 mois. À l'année : réduction sur la première année seulement. */
export async function founderCoupon(env, tier, period, extraMonths = 0) {
  const t = TIERS[tier], off = t[period] - t[period === "year" ? "founderYear" : "founderMonth"];
  if (!(off > 0)) return null;
  // Avec un 1er mois à 1 € ou offert, la réduction court 1 mois de plus : 12 mois de prix fondateur réellement payés
  const id = `recharge_fondateur_${tier}_${period}_${off}${period === "month" && extraMonths ? "_m" + (PRICING.founder.guaranteeMonths + extraMonths) : ""}`;
  try { await stripe(env, "GET", `coupons/${id}`); return id; } catch (e) { /* pas encore créée */ }
  await stripe(env, "POST", "coupons", {
    id, currency: "eur", amount_off: off, name: `Prix fondateur ${t.name}`,
    ...(period === "year" ? { duration: "once" } : { duration: "repeating", duration_in_months: PRICING.founder.guaranteeMonths + (extraMonths || 0) })
  });
  return id;
}

/* Offre de bienvenue (16/12, pricing.json exitOffer) : proposée quand on quitte l'écran des offres, valable 30 minutes.
   Pro au mois, réduction répétée pendant la même durée que le prix fondateur, puis prix en vigueur. */
export const EXIT = PRICING.exitOffer && PRICING.exitOffer.month > 0 ? PRICING.exitOffer : null;
export async function exitCoupon(env) {
  const t = TIERS.pro, off = t.month - EXIT.month;
  if (!(off > 0)) return null;
  const months = EXIT.months || PRICING.founder.guaranteeMonths;
  const id = `recharge_bienvenue_pro_month_${off}_m${months}`;
  try { await stripe(env, "GET", `coupons/${id}`); return id; } catch (e) { /* pas encore créée */ }
  await stripe(env, "POST", "coupons", { id, currency: "eur", amount_off: off, name: "Offre de bienvenue Pro", duration: "repeating", duration_in_months: months });
  return id;
}

/* 2. Au retour du paiement : vérifier chez Stripe, puis créer ou mettre à jour le compte */
export async function confirm(env, id) {
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(String(id || ""))) throw new BillingError(400, "Lien de paiement invalide.");
  const s = await stripe(env, "GET", `checkout/sessions/${id}`, { expand: { 0: "subscription" } });
  const sub = s.subscription;
  // Un lien de retour de paiement ne sert que dans les 2 jours (en plus d'être à usage unique)
  if (s.created && Date.now() - s.created * 1000 > 2 * 24 * 3600 * 1000) throw new BillingError(400, "Ce lien de paiement a expiré. Connectez-vous avec votre email.");
  if (s.mode !== "subscription" || s.status !== "complete" || !sub || !ACTIVE.includes(sub.status)) throw new BillingError(402, "Le paiement n'est pas terminé.");
  const email = String((s.customer_details && s.customer_details.email) || s.customer_email || "").trim().toLowerCase();
  if (!email) throw new BillingError(400, "Email introuvable sur ce paiement.");
  const md = sub.metadata || {}, tier = TIERS[md.tier] ? md.tier : "pro";
  const it = sub.items && sub.items.data && sub.items.data[0], pr = it && it.price;
  const interval = pr && pr.recurring && pr.recurring.interval || "month";
  const amount = netAmount(sub, pr);   // après la réduction « prix fondateur », s'il y en a une
  return { amount, interval, email, customer: typeof s.customer === "string" ? s.customer : s.customer && s.customer.id, sub: sub.id, firstEuro: md.first_euro === "1" || md.first_euro === 1, userId: s.client_reference_id || null, refMonths: Math.max(0, +(md.ref_months || 0)),
    trialEnd: sub.trial_end ? sub.trial_end * 1000 : null, tier, privateCode: String(md.private_code || "").slice(0, 24), founder: md.founder === "1" || md.founder === 1, teamName: String(md.team_name || "").slice(0, 60), teamCode: String(md.team_code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12), refCode: String(md.ref_code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12),
    addons: String(md.addons || "").split(",").filter(k => k && PRICING.addons && PRICING.addons[k]) };
}

/* 3. L'espace client Stripe : carte, factures, résiliation */
export async function portal(env, origin, user) {
  if (!user.stripe_customer) throw new BillingError(400, "Aucun abonnement sur ce compte.");
  const s = await stripe(env, "POST", "billing_portal/sessions", { customer: user.stripe_customer, return_url: `${origin}/app/` });
  return s.url;
}

/* 4. Le statut de l'abonnement, revérifié au plus toutes les 12 h */
export async function refreshPlan(env, db, u) {
  if (!u.stripe_sub || !env.STRIPE_SECRET_KEY) return u.plan;
  if (u.plan_checked_at && Date.now() - u.plan_checked_at < (env.PLAN_RECHECK_MS ? +env.PLAN_RECHECK_MS : RECHECK)) return u.plan;
  try {
    const sub = await stripe(env, "GET", `subscriptions/${u.stripe_sub}`);
    const plan = ACTIVE.includes(sub.status) ? (TIERS[u.tier] ? u.tier : "recharge") : "free";
    await db.prepare("UPDATE users SET plan = ?, plan_checked_at = ? WHERE id = ?").bind(plan, Date.now(), u.id).run();
    try { await db.prepare("UPDATE users SET pay_status = ? WHERE id = ?").bind(["past_due", "unpaid", "incomplete"].includes(sub.status) ? sub.status : null, u.id).run(); } catch (e) { /* colonne pas encore créée */ }
    if (sub.status === "active") await rewardReferral(env, db, u.id);   // premier vrai paiement, après l'essai
    return plan;
  } catch (e) { return u.plan; }   // Stripe injoignable : on garde le dernier statut connu
}

/* Prix Ambassadeur, sans limite de durée (réduction Stripe « forever ») : Pro 9,90 €/mois ou 99 €/an (pricing.json ambassadorMonth/Year) ;
   Équipe : le prix fondateur Équipe. Une personne au prix fondateur garde le plus bas des deux, à vie. */
export async function ambassadorCoupon(env, tier, period, founder) {
  const t = TIERS[tier]; if (!t) return null;
  const y = period === "year", fp = t[y ? "founderYear" : "founderMonth"], ap = t[y ? "ambassadorYear" : "ambassadorMonth"] || fp;
  const off = t[period] - (founder ? Math.min(fp, ap) : ap);
  if (!(off > 0)) return null;
  const id = `recharge_ambassadeur_${tier}_${period}_${off}`;
  try { await stripe(env, "GET", `coupons/${id}`); return id; } catch (e) { /* pas encore créée */ }
  await stripe(env, "POST", "coupons", { id, currency: "eur", amount_off: off, name: `Prix Ambassadeur ${t.name}`, duration: "forever" });
  return id;
}
/* Passer l'abonnement d'une ambassadrice au prix Ambassadrice. Pas touché : prix privé (code), prix spécial d'équipe, prix déjà plus bas. */
export async function applyAmbassador(env, subId) {
  const sub = await stripe(env, "GET", `subscriptions/${subId}`);
  if (!ACTIVE.includes(sub.status) || (sub.metadata && sub.metadata.private_code)) return false;
  const it = sub.items && sub.items.data && sub.items.data[0], pr = it && it.price, iv = pr && pr.recurring && pr.recurring.interval === "year" ? "year" : "month";
  if (!pr) return false;
  const tier = ["pro", "equipe"].find(k => TIERS[k][iv] === pr.unit_amount);   // (anciens prix : non reconnus, on n'y touche pas)
  if (!tier) return false;   // prix spécial ou privé : on n'y touche pas
  const disc = sub.discount || (Array.isArray(sub.discounts) && typeof sub.discounts[0] === "object" ? sub.discounts[0] : null);
  const cid = disc && disc.coupon && String(disc.coupon.id || "");
  if (cid && cid.startsWith("recharge_ambassadeur_")) return false;   // déjà fait
  if (cid && !cid.startsWith("recharge_fondateur_")) return false;    // autre réduction : on ne cumule pas
  const coupon = await ambassadorCoupon(env, tier, iv, !!(cid && cid.startsWith("recharge_fondateur_")));   // au prix fondateur : garde le plus bas, à vie
  if (!coupon) return false;
  await stripe(env, "POST", `subscriptions/${subId}`, { discounts: { 0: { coupon } }, proration_behavior: "none" });
  return true;
}

/* Parrainage (en solo ou en équipe) : au premier vrai paiement d'une invitée ou d'un nouveau membre, la personne qui l'a fait venir gagne 1 mois,
   3 mois par an au plus. Dès 3 filleules abonnées, elle devient Ambassadrice : le prix fondateur, tant que son abonnement continue.
   Si la marraine est abonnée, le mois est déduit de sa prochaine facture (crédit Stripe) ;
   sinon il est mis de côté et ajouté à son essai quand elle s'abonnera. */
const REF = PRICING.referral || {};
function inviteeDays() { const d = (PRICING.referral || {}).inviteeDays; return typeof d === "number" ? d : 30; }
async function rewardReferral(env, db, userId) {
  try {
    const me = await db.prepare("SELECT referred_by, ref_rewarded_at FROM users WHERE id = ?").bind(userId).first();
    if (!me || !me.referred_by || me.ref_rewarded_at) return;
    const upd = await db.prepare("UPDATE users SET ref_rewarded_at = ? WHERE id = ? AND ref_rewarded_at IS NULL").bind(Date.now(), userId).run();
    if (!upd.meta || !upd.meta.changes) return;                 // déjà récompensée (deux vérifications en même temps)
    if (REF.rewards === false) return;   // depuis le 10/12/2026 : plus de mois gagnés ni de prix Ambassadeur (récompense = 5 personnes qui paient, worker/leadfree.js)
    const sp = await db.prepare("SELECT stripe_customer, stripe_sub, ambassador_at FROM users WHERE id = ?").bind(me.referred_by).first();
    const cnt = await db.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN ref_rewarded_at > ? THEN 1 ELSE 0 END) AS y FROM users WHERE referred_by = ? AND ref_rewarded_at IS NOT NULL")
      .bind(Date.now() - 365 * 864e5, me.referred_by).first();
    // Ambassadrice dès 3 filleules abonnées
    if (sp && !sp.ambassador_at && cnt && cnt.n >= (REF.ambassadorAfter || 3)) {
      await db.prepare("UPDATE users SET ambassador_at = ? WHERE id = ? AND ambassador_at IS NULL").bind(Date.now(), me.referred_by).run();
      if (sp.stripe_sub) { try { await applyAmbassador(env, sp.stripe_sub); } catch (e) { console.error("ambassadrice : prix", e && e.message); } }
    }
    if (cnt && cnt.y > (REF.monthsPerYear || 3)) return;   // plafond : 3 mois offerts par an
    if (sp && sp.stripe_customer && sp.stripe_sub) {
      try {
        const sub = await stripe(env, "GET", `subscriptions/${sp.stripe_sub}`);
        const price = sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price;
        if (ACTIVE.includes(sub.status) && price) {
          const amount = price.recurring && price.recurring.interval === "year" ? Math.round(price.unit_amount / 12) : price.unit_amount;
          await stripe(env, "POST", `customers/${sp.stripe_customer}/balance_transactions`, { amount: -amount, currency: "eur", description: "Parrainage Recharge : 1 mois offert" });
          return;
        }
      } catch (e) { console.error("parrainage: crédit Stripe impossible, mis de côté", e && e.message); }
    }
    await db.prepare("UPDATE users SET ref_pending = MIN(ref_pending + 1, 3) WHERE id = ?").bind(me.referred_by).run();
  } catch (e) { console.error("parrainage", e && e.message); }
}

/* Pause d'un mois (abonnement mensuel, une fois tous les 6 mois) : aucun prélèvement pendant 30 jours,
   l'accès et les données restent, puis l'abonnement reprend tout seul. Plutôt que de perdre une abonnée. */
export async function pauseSub(env, u, pausedBefore) {
  if (!u.stripe_sub || !env.STRIPE_SECRET_KEY) throw new BillingError(400, "Aucun abonnement sur ce compte.");
  if (pausedBefore && Date.now() - pausedBefore < 180 * 864e5) throw new BillingError(409, "Vous avez déjà fait une pause ces 6 derniers mois.");
  const sub = await stripe(env, "GET", `subscriptions/${u.stripe_sub}`);
  if (sub.status === "trialing") throw new BillingError(400, "Pendant l'essai, rien n'est prélevé : pas besoin de pause.");
  if (sub.status !== "active") throw new BillingError(400, "Cet abonnement ne peut pas être mis en pause.");
  if (sub.pause_collection) throw new BillingError(409, "Votre abonnement est déjà en pause.");
  const price = sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price;
  if (!price || !price.recurring || price.recurring.interval !== "month") throw new BillingError(400, "La pause concerne l'abonnement mensuel. Votre abonnement annuel est déjà payé jusqu'à sa date anniversaire.");
  const until = Date.now() + 30 * 864e5;
  await stripe(env, "POST", `subscriptions/${u.stripe_sub}`, { pause_collection: { behavior: "void", resumes_at: Math.floor(until / 1000) } });
  return until;
}

/* 5. Suppression du compte : l'abonnement s'arrête aussi, pour ne plus rien payer */
export async function cancelSub(env, u) {
  if (!u.stripe_sub || !env.STRIPE_SECRET_KEY) return;
  try { await stripe(env, "DELETE", `subscriptions/${u.stripe_sub}`); } catch (e) { console.error("Stripe: résiliation impossible", u.stripe_sub); }
}

/* 1er mois à 1 € : l'abonnement démarre avec 30 jours sans prélèvement, et on facture tout de suite 1 € à part
   (facture séparée : la réduction fondateur de l'abonnement ne s'y applique pas). Une seule fois par personne. */
export async function chargeFirstEuro(env, customer, subId) {
  if (!FIRST || !customer) return false;
  await stripe(env, "POST", "invoiceitems", { customer, amount: FIRST.price, currency: "eur", description: "Recharge · 1er mois à 1 €", metadata: { first_euro_sub: subId } });
  const inv = await stripe(env, "POST", "invoices", { customer, collection_method: "charge_automatically", pending_invoice_items_behavior: "include", auto_advance: "true", metadata: { first_euro_sub: subId } });
  await stripe(env, "POST", `invoices/${inv.id}/finalize`, {});
  try { await stripe(env, "POST", `invoices/${inv.id}/pay`, {}); } catch (e) { /* carte refusée : Stripe relancera, l'essai continue */ }
  return true;
}
