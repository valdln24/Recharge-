/* Baisse du prix fondateur pour les fondateurs déjà abonnés (19/12/2026).
   Grille du 19/12 : Essentiel 7,90 €, Pro 11,90 €, Équipe 9,90 € par personne (pricing.json).
   Abonnement au mois avec un coupon fondateur plus petit que la nouvelle réduction → nouveau coupon, sans prorata :
   le nouveau prix s'applique à la prochaine échéance, pour les mois qui restent sur les 12 mois garantis (jamais plus).
   Abonnement à l'année : déjà payé, on n'y touche pas (remboursement de la différence à faire à la main dans Stripe ;
   ces personnes sont comptées dans « yearly »). Prix réservé (réseau, code privé), Ambassadeur : inchangés.
   Passage horaire, 25 changements Stripe au plus ; chaque personne n'est traitée qu'une fois (users.founder_grid). */
import { TIERS, PRICING, stripe, founderCoupon } from "./billing.js";

const GRID = PRICING.version;   // une nouvelle version de la grille = un nouveau passage
const MAX_OPS = 25;

export async function founderDrop(env) {
  if (!env.DB || !env.STRIPE_SECRET_KEY) return { skipped: "base ou Stripe non branché" };
  const rows = (await env.DB.prepare("SELECT id, stripe_sub, founder_since FROM users WHERE founder = 1 AND stripe_sub IS NOT NULL AND COALESCE(founder_grid, '') != ? LIMIT 60").bind(GRID).all().catch(() => ({ results: [] }))).results || [];
  const out = { seen: rows.length, lowered: 0, yearly: 0, kept: 0, errors: 0 };
  let ops = 0;
  for (const u of rows) {
    if (ops >= MAX_OPS) break;
    let done = true;
    try {
      ops++;
      const sub = await stripe(env, "GET", `subscriptions/${u.stripe_sub}`);
      const disc = sub.discount || (Array.isArray(sub.discounts) && typeof sub.discounts[0] === "object" ? sub.discounts[0] : null);
      const cid = disc && disc.coupon ? String(disc.coupon.id || "") : "";
      const m = /^recharge_fondateur_(essentiel|pro|equipe)_(month|year)_(\d+)/.exec(cid);
      const it = sub.items && sub.items.data && sub.items.data[0], pr = it && it.price;
      if (!["active", "trialing", "past_due"].includes(sub.status) || !m || !pr) { out.kept++; }
      else {
        const [, tier, iv] = m, T = TIERS[tier], off = +m[3];
        const target = T && T[iv] - T[iv === "year" ? "founderYear" : "founderMonth"];
        if (!T || pr.unit_amount !== T[iv] || !(target > off)) out.kept++;   // prix de base différent (réservé) ou déjà au bon prix
        else if (iv === "year") out.yearly++;
        else {
          /* Mois garantis restants : 12 mois depuis la souscription au prix fondateur */
          const since = u.founder_since || (sub.start_date ? sub.start_date * 1000 : Date.now());
          const used = Math.floor((Date.now() - since) / (30.44 * 864e5));
          const rem = Math.max(1, (PRICING.founder.guaranteeMonths || 12) - used);
          const coupon = await founderCoupon(env, tier, "month", rem - (PRICING.founder.guaranteeMonths || 12));
          ops++;
          await stripe(env, "POST", `subscriptions/${u.stripe_sub}`, { discounts: { 0: { coupon } }, proration_behavior: "none" });
          out.lowered++;
        }
      }
    } catch (e) { out.errors++; done = false; console.error("baisse fondateur", u.id, e && e.message); }
    if (done) await env.DB.prepare("UPDATE users SET founder_grid = ? WHERE id = ?").bind(GRID, u.id).run().catch(() => {});
  }
  return out;
}
