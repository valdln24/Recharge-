// Recharge · abonnement offert dès 5 personnes qui paient, venues grâce à vous.
// Pour tout le monde, seul ou en équipe (depuis le 10/12/2026, remplace les mois gagnés du parrainage) :
// dès 5 personnes qui paient et dont vous êtes la personne du dessus (users.referred_by : venues par votre lien,
// ou placées directement sous vous dans l'équipe), votre abonnement est offert. Les accès offerts, les places en attente
// et les paiements en échec ne comptent pas.
// - abonnement Stripe : les prélèvements sont suspendus (pause_collection « void » : aucune facture due, l'accès continue) ;
// - pas d'abonnement (version gratuite) : accès offert, marqué « 5 personnes : abonnement offert ».
// Sous 5 : les prélèvements reprennent à l'échéance suivante (ou l'accès offert s'arrête). Un email prévient à chaque fois.
// Vérifié chaque heure (cron). Aucun secret ici : STRIPE_SECRET_KEY et RESEND_API_KEY sont des secrets Cloudflare.
import { PRICING, stripe } from "./billing.js";

export const LEAD_FREE_AT = (PRICING.leader && PRICING.leader.freeAt) || 5;
/* Depuis le 12/12/2026, la règle est remplacée par la recommandation à 25 % (worker/gains.js) : enabled false = on rend la main à tout le monde, proprement */
export const LEAD_FREE_ON = !(PRICING.leader && PRICING.leader.enabled === false);
const MAX_STRIPE = 25;   // changements Stripe par passage (le reste au passage suivant)
const NOTES = ["5 personnes : abonnement offert", "tête de réseau offerte"];   // la 2e : ancien nom, reconnu pour pouvoir l'arrêter
const NOTE = NOTES[0];
/* Une personne qui paie vraiment : un abonnement Stripe à son nom, sans paiement en échec. Les accès offerts ne comptent pas. */
export const PAYER_SQL = "plan IN ('recharge','fondatrice','equipe','starter','pro','essentiel') AND stripe_sub IS NOT NULL AND (pay_status IS NULL OR pay_status = '')";

export async function directPayers(env, userId) {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND id != ? AND ${PAYER_SQL}`).bind(userId, userId).first();
  return (r && r.n) || 0;
}

export async function mail(env, to, subject, lines) {
  if (!env.RESEND_API_KEY || !to) return;
  const origin = env.APP_ORIGIN || "https://getrecharge.fr", esc = s => String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5f2"><div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;color:#101312">
    <p style="font-size:19px;font-weight:bold;margin:0 0 14px">${esc(subject)}</p>${lines.map(l => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${esc(l)}</p>`).join("")}
    <p style="margin:18px 0 22px"><a href="${origin}/app/" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 24px;border-radius:999px">Ouvrir Recharge</a></p>
    <p style="font-size:12px;color:#6b706e;line-height:1.5;margin:0">Une question ? Répondez simplement à cet email.</p></div></body></html>`;
  try { const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], reply_to: env.EMAIL_REPLY_TO || undefined, subject, html, text: lines.join("\n\n") + `\n\n${origin}/app/` }) });
    if (!r.ok) console.error("abonnement offert : email", r.status); } catch (e) { console.error("abonnement offert : email", e && e.message); }
}

export async function leadFreeCheck(env) {
  if (!env.DB) return { skipped: "base non branchée" };
  const now = Date.now(), out = { people: 0, on: 0, off: 0 };
  let ops = 0;
  // Les personnes à regarder : celles qui ont 5 personnes qui paient sous elles, et celles qui ont déjà l'abonnement offert
  const ids = new Set();
  for (const r of ((await env.DB.prepare(`SELECT referred_by AS id FROM users WHERE referred_by IS NOT NULL AND ${PAYER_SQL} GROUP BY referred_by HAVING COUNT(*) >= ?`).bind(LEAD_FREE_AT).all()).results || [])) ids.add(r.id);
  for (const r of ((await env.DB.prepare("SELECT id FROM users WHERE lead_free > 0").all()).results || [])) ids.add(r.id);
  for (const id of ids) {
    const h = await env.DB.prepare("SELECT id, email, plan, stripe_sub, lead_free, gift_note FROM users WHERE id = ?").bind(id).first();
    if (!h || h.plan === "attente" || String(h.plan || "").startsWith("attente")) continue;
    out.people++;
    const n = await directPayers(env, h.id), want = LEAD_FREE_ON && n >= LEAD_FREE_AT, cur = +h.lead_free || 0;
    if (want && !cur) {
      if (h.stripe_sub && h.plan !== "free" && h.plan !== "offert") {   // abonnement Stripe : prélèvements suspendus
        if (!env.STRIPE_SECRET_KEY || ops >= MAX_STRIPE) continue; ops++;
        try { await stripe(env, "POST", `subscriptions/${h.stripe_sub}`, { pause_collection: { behavior: "void" }, metadata: { lead_free: "1" } }); }
        catch (e) { console.error("abonnement offert : pause", e && e.message); continue; }
        await env.DB.prepare("UPDATE users SET lead_free = 1, lead_free_at = ? WHERE id = ?").bind(now, h.id).run();
      } else if (h.plan === "free") {   // version gratuite : accès offert par la règle
        await env.DB.prepare("UPDATE users SET plan = 'offert', gift_until = NULL, gift_note = ?, lead_free = 2, lead_free_at = ? WHERE id = ?").bind(NOTE, now, h.id).run();
      } else continue;   // accès déjà offert à la main : rien à faire
      out.on++;
      await mail(env, h.email, "Votre abonnement Recharge est offert", [`${n} personnes venues grâce à vous paient Recharge : bravo !`, `Votre abonnement est désormais offert, sans rien faire. Tout reste comme avant pour vous.`, `Il reste offert tant qu'au moins ${LEAD_FREE_AT} de ces personnes continuent.`]);
    } else if (!want && cur) {
      if (cur === 1) {
        if (!env.STRIPE_SECRET_KEY || ops >= MAX_STRIPE) continue; ops++;
        try { if (h.stripe_sub) await stripe(env, "POST", `subscriptions/${h.stripe_sub}`, { pause_collection: "", metadata: { lead_free: "" } }); }
        catch (e) { console.error("abonnement offert : reprise", e && e.message); continue; }
        await env.DB.prepare("UPDATE users SET lead_free = 0, lead_free_at = ? WHERE id = ?").bind(now, h.id).run();
      } else {   // accès offert par la règle : seulement s'il n'a pas été changé entre-temps (abonnement pris, accès donné à la main)
        await env.DB.prepare("UPDATE users SET plan = CASE WHEN plan = 'offert' AND gift_note IN (?, ?) THEN 'free' ELSE plan END, gift_note = CASE WHEN gift_note IN (?, ?) THEN NULL ELSE gift_note END, lead_free = 0, lead_free_at = ? WHERE id = ?").bind(NOTES[0], NOTES[1], NOTES[0], NOTES[1], now, h.id).run();
      }
      out.off++;
      const miss = LEAD_FREE_AT - n;
      if (!LEAD_FREE_ON) { await mail(env, h.email, "Votre abonnement Recharge : du nouveau", ["La règle « 5 personnes = abonnement offert » est remplacée par la recommandation : vous touchez maintenant 25 % de ce que paie chaque personne que vous avez recommandée, chaque mois, tant qu'elle reste abonnée.", "Ces gains réduisent d'abord votre abonnement, et ce qui dépasse vous est versé.", cur === 1 ? "Votre abonnement reprend à votre prochaine échéance, au même prix qu'avant, moins vos gains. Vous pouvez résilier en ligne à tout moment." : "Votre accès revient à la version gratuite, avec tous vos clients."]); continue; }
      await mail(env, h.email, "Votre abonnement Recharge n'est plus offert", [`${n} personne${n > 1 ? "s" : ""} venue${n > 1 ? "s" : ""} grâce à vous paie${n > 1 ? "nt" : ""} Recharge. L'abonnement offert en demande ${LEAD_FREE_AT}.`,
        cur === 1 ? `Votre abonnement reprend à votre prochaine échéance, au même prix qu'avant. Vous pouvez résilier en ligne à tout moment (Menu › Mon compte).` : `Votre accès revient à la version gratuite, avec tous vos clients.`,
        `Il manque ${miss} personne${miss > 1 ? "s" : ""} : dès ${LEAD_FREE_AT}, votre abonnement est de nouveau offert, tout seul.`]);
    }
  }
  return out;
}
