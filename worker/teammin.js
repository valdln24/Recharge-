// Recharge · la règle des 5 de l'offre Équipe.
// Une équipe, c'est 5 personnes minimum, tête de réseau comprise. Une nouvelle équipe a 30 jours pour les réunir :
// - 7 jours avant la fin, un email prévient la tête de réseau et les membres qui paient le tarif Équipe ;
// - à la fin, si l'équipe compte moins de 5 personnes, ces parts passent au prix Pro à leur prochaine échéance (aucun prorata) ;
// - dès que l'équipe atteint 5, le tarif Équipe revient tout seul. Si elle repasse sous 5, un nouveau délai de 30 jours s'ouvre.
// Pas concernés : un réseau qui en a rejoint un autre (il compte dans le réseau du dessus), une équipe à prix spécial (back-office),
// une part à prix privé (code bêta) : seule une part au tarif Équipe normal est modifiée.
// Aucun secret ici : STRIPE_SECRET_KEY et RESEND_API_KEY sont des secrets Cloudflare.
import { TIERS, stripe, founderCoupon, ambassadorCoupon } from "./billing.js";

const DAY = 864e5, GRACE = 30 * DAY, WARN = 7 * DAY, MIN = TIERS.equipe.minSeats || 5;
const RULE_START = Date.parse("2026-12-09T00:00:00+01:00");   // les équipes déjà là ont aussi 30 jours, à partir de la mise en ligne de la règle
const PAID = ["recharge", "fondatrice", "equipe", "starter", "pro", "essentiel", "offert"];
const MAX_STRIPE = 25;   // changements d'abonnement par passage (le reste au passage suivant, chaque heure)
const eur = c => (c / 100).toFixed(2).replace(".", ",").replace(",00", "") + " €";
const fr = ms => new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
const esc = s => String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

async function mail(env, to, subject, lines, origin) {
  if (!env.RESEND_API_KEY || !to) return;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5f2"><div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;color:#101312">
    <p style="font-size:19px;font-weight:bold;margin:0 0 14px">${esc(subject)}</p>${lines.map(l => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${esc(l)}</p>`).join("")}
    <p style="margin:18px 0 22px"><a href="${origin}/app/" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 24px;border-radius:999px">Ouvrir Mon équipe</a></p>
    <p style="font-size:12px;color:#6b706e;line-height:1.5;margin:0">Une question ? Répondez simplement à cet email.</p></div></body></html>`;
  try { const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], reply_to: env.EMAIL_REPLY_TO || undefined, subject, html, text: lines.join("\n\n") + `\n\n${origin}/app/` }) });
    if (!r.ok) console.error("règle des 5 : email", r.status); } catch (e) { console.error("règle des 5 : email", e && e.message); }
}

/* Un produit Stripe par offre, créé une seule fois (identifiant fixe) */
const made = new Set();
export async function product(env, tier) {
  const id = `recharge_part_${tier}`;
  if (made.has(id)) return id;
  made.add(id);
  try { await stripe(env, "GET", `products/${id}`); return id; } catch (e) { /* pas encore créé */ }
  await stripe(env, "POST", "products", { id, name: `Recharge ${TIERS[tier].name}` });
  return id;
}

/* Passer une part d'un prix à l'autre (equipe → pro, ou pro → equipe), à la prochaine échéance. Renvoie le nouveau montant, ou null si la part n'est pas concernée. */
export async function switchPart(env, u, from, to) {
  const sub = await stripe(env, "GET", `subscriptions/${u.stripe_sub}`);
  if (!["active", "trialing", "past_due"].includes(sub.status)) return null;
  const it = sub.items && sub.items.data && sub.items.data[0], pr = it && it.price, iv = pr && pr.recurring && pr.recurring.interval === "year" ? "year" : "month";
  if (!it || !pr || pr.unit_amount !== TIERS[from][iv]) return null;   // prix spécial ou privé : on n'y touche pas
  const disc = sub.discount || (Array.isArray(sub.discounts) && typeof sub.discounts[0] === "object" ? sub.discounts[0] : null);
  const cid = disc && disc.coupon ? String(disc.coupon.id || "") : "";
  const amb = cid.startsWith(`recharge_ambassadeur_${from}_`), founder = amb || cid.startsWith(`recharge_fondateur_${from}_`);
  const wasFounder = !!u.founder;   // Ambassadeur au prix fondateur : garde le plus bas des deux
  const coupon = amb ? await ambassadorCoupon(env, to, iv, wasFounder) : founder ? await founderCoupon(env, to, iv) : null;
  await stripe(env, "POST", `subscriptions/${u.stripe_sub}`, {
    items: { 0: { id: it.id, price_data: { currency: "eur", product: await product(env, to), unit_amount: TIERS[to][iv], recurring: { interval: iv } } } },
    proration_behavior: "none", ...(coupon ? { discounts: { 0: { coupon } } } : {}), metadata: { price_rule: to === "pro" ? "equipe_moins_de_5" : "" }
  });
  const T = TIERS[to], y = iv === "year", fp = T[y ? "founderYear" : "founderMonth"], ap = T[y ? "ambassadorYear" : "ambassadorMonth"] || fp;
  return { amount: amb ? (wasFounder ? Math.min(fp, ap) : ap) : founder ? fp : T[iv], iv };
}

export async function teamMinCheck(env) {
  if (!env.DB || !env.STRIPE_SECRET_KEY) return { skipped: "base ou Stripe non branché" };
  // Prix unique (10/12/2026) : le prix Équipe = le prix Pro, la règle des 5 n'a plus d'objet. Gardée (cachée) si un jour les prix redeviennent différents.
  if (!(TIERS.equipe.month < TIERS.pro.month)) return { skipped: "prix unique" };
  const origin = env.APP_ORIGIN || "https://getrecharge.fr", now = Date.now(), out = { teams: 0, warned: 0, down: 0, up: 0 };
  let ops = 0;
  const teams = (await env.DB.prepare("SELECT id, name, owner_id, created_at, price_month, price_year, min_deadline, min_warned, below_min FROM teams WHERE merged_into IS NULL").all()).results || [];
  for (const t of teams) {
    if (t.price_month || t.price_year) continue;   // prix spécial d'équipe : la règle ne s'applique pas
    out.teams++;
    const mem = (await env.DB.prepare("SELECT id, email, plan, stripe_sub, team_pro, founder FROM users WHERE team_id = ? OR id = ?").bind(t.id, t.owner_id).all()).results || [];
    const n = mem.filter(m => PAID.includes(m.plan)).length, owner = mem.find(m => m.id === t.owner_id);
    const parts = mem.filter(m => m.plan === "equipe" && m.stripe_sub);
    if (n >= MIN) {   // 5 ou plus : délai clos, et le tarif Équipe revient pour les parts passées au prix Pro
      const back = mem.filter(m => m.team_pro && m.stripe_sub);
      for (const m of back) { if (ops >= MAX_STRIPE) break; ops++;
        try { const r = await switchPart(env, m, "pro", "equipe"); await env.DB.prepare("UPDATE users SET team_pro = 0 WHERE id = ?").bind(m.id).run();
          if (r) { out.up++; await mail(env, m.email, `Équipe « ${t.name} » : le tarif Équipe revient`, [`Votre équipe compte maintenant ${n} personnes : bravo !`, `Votre part repasse au tarif Équipe (${eur(r.amount)} par ${r.iv === "year" ? "an" : "mois"}) à votre prochaine échéance. Rien à faire de votre côté.`], origin); }
        } catch (e) { console.error("règle des 5 : retour", e && e.message); } }
      if (t.min_deadline !== 0 || t.below_min || t.min_warned) await env.DB.prepare("UPDATE teams SET min_deadline = 0, min_warned = 0, below_min = 0 WHERE id = ?").bind(t.id).run();
      continue;
    }
    // Moins de 5 : le délai (30 jours après la création, ou après être repassée sous 5)
    let deadline = t.min_deadline;
    if (deadline == null) deadline = Math.max(t.created_at || now, RULE_START) + GRACE;
    else if (deadline === 0) deadline = now + GRACE;
    if (deadline !== t.min_deadline) await env.DB.prepare("UPDATE teams SET min_deadline = ? WHERE id = ?").bind(deadline, t.id).run();
    const miss = MIN - n;
    if (!t.min_warned && !t.below_min && now >= deadline - WARN && now < deadline) {
      await env.DB.prepare("UPDATE teams SET min_warned = 1 WHERE id = ?").bind(t.id).run(); out.warned++;
      const p = `${eur(TIERS.pro.month)} par mois`;
      if (owner) await mail(env, owner.email, `Équipe « ${t.name} » : encore ${miss} personne${miss > 1 ? "s" : ""} pour garder le tarif Équipe`, [`Votre équipe compte ${n} personne${n > 1 ? "s" : ""}, vous comprise. Le tarif Équipe demande 5 personnes.`, `Il vous reste jusqu'au ${fr(deadline)} pour les réunir. Envoyez votre lien d'équipe depuis « Mon équipe ».`, `Sinon, les parts Équipe passeront au prix Pro (${p}) à leur prochaine échéance, jusqu'à ce que l'équipe atteigne 5. Le tarif Équipe reviendra alors tout seul.`], origin);
      for (const m of parts) if (!owner || m.id !== owner.id) await mail(env, m.email, `Équipe « ${t.name} » : encore ${miss} personne${miss > 1 ? "s" : ""} pour garder le tarif Équipe`, [`Le tarif Équipe demande 5 personnes dans l'équipe. Il en manque ${miss}, et il reste jusqu'au ${fr(deadline)}.`, `Vous connaissez quelqu'un ? Votre lien d'équipe est dans « Mon équipe ».`, `Sans les 5 personnes, votre part passera au prix Pro (${p}) à sa prochaine échéance. Vous pourrez toujours résilier en ligne.`], origin);
    }
    if (now >= deadline) {
      if (!t.below_min) await env.DB.prepare("UPDATE teams SET below_min = 1 WHERE id = ?").bind(t.id).run();
      for (const m of parts.filter(x => !x.team_pro)) { if (ops >= MAX_STRIPE) break; ops++;
        try { const r = await switchPart(env, m, "equipe", "pro"); await env.DB.prepare("UPDATE users SET team_pro = ? WHERE id = ?").bind(r ? 1 : 0, m.id).run();
          if (r) { out.down++; await mail(env, m.email, `Équipe « ${t.name} » : votre part passe au prix Pro`, [`Votre équipe compte ${n} personne${n > 1 ? "s" : ""}. Le tarif Équipe demande 5 personnes.`, `À votre prochaine échéance, votre part passe au prix Pro : ${eur(r.amount)} par ${r.iv === "year" ? "an" : "mois"}. Vous gardez tout Recharge, comme avant.`, `Dès que l'équipe compte 5 personnes, le tarif Équipe revient tout seul. Vous pouvez aussi résilier en ligne à tout moment (Menu › Mon compte).`], origin); }
        } catch (e) { console.error("règle des 5 : passage au prix Pro", e && e.message); } }
    }
  }
  return out;
}

/* Un code privé ne sert qu'une fois : un abonnement repris avec un code déjà utilisé repasse au prix normal à la prochaine échéance */
export async function toNormalPrice(env, subId, tier) {
  const sub = await stripe(env, "GET", `subscriptions/${subId}`);
  const it = sub.items && sub.items.data && sub.items.data[0], iv = it && it.price && it.price.recurring && it.price.recurring.interval === "year" ? "year" : "month";
  if (!it || !TIERS[tier]) return;
  await stripe(env, "POST", `subscriptions/${subId}`, { items: { 0: { id: it.id, price_data: { currency: "eur", product: await product(env, tier), unit_amount: TIERS[tier][iv], recurring: { interval: iv } } } }, proration_behavior: "none", metadata: { private_code: "" } });
}
