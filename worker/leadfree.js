// Recharge · tête de réseau offerte.
// Dès 5 personnes qui paient dans son équipe (elle non comprise ; les accès offerts et les places en attente ne comptent pas),
// l'abonnement de la tête de réseau est offert :
// - elle a un abonnement Stripe : les prélèvements sont suspendus (pause_collection « void » : aucune facture due, l'accès continue) ;
// - elle n'a pas d'abonnement (version gratuite) : elle reçoit un accès offert, marqué « tête de réseau offerte ».
// Si l'équipe repasse sous 5, les prélèvements reprennent à l'échéance suivante (ou l'accès offert s'arrête). Un email la prévient à chaque fois.
// Vérifié chaque heure (cron). Aucun secret ici : STRIPE_SECRET_KEY et RESEND_API_KEY sont des secrets Cloudflare.
import { PRICING, stripe } from "./billing.js";

export const LEAD_FREE_AT = (PRICING.leader && PRICING.leader.freeAt) || 5;
const MAX_STRIPE = 25;   // changements Stripe par passage (le reste au passage suivant)
const NOTE = "tête de réseau offerte";
/* Une personne qui paie vraiment : un abonnement Stripe à son nom, sans paiement en échec. Les accès offerts ne comptent pas. */
export const PAYER_SQL = "plan IN ('recharge','fondatrice','equipe','starter','pro') AND stripe_sub IS NOT NULL AND (pay_status IS NULL OR pay_status = '')";

export async function payersCount(env, teamId, ownerId) {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND id != ? AND ${PAYER_SQL}`).bind(teamId, ownerId).first();
  return (r && r.n) || 0;
}

async function mail(env, to, subject, lines) {
  if (!env.RESEND_API_KEY || !to) return;
  const origin = env.APP_ORIGIN || "https://getrecharge.fr", esc = s => String(s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5f2"><div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;color:#101312">
    <p style="font-size:19px;font-weight:bold;margin:0 0 14px">${esc(subject)}</p>${lines.map(l => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${esc(l)}</p>`).join("")}
    <p style="margin:18px 0 22px"><a href="${origin}/app/" style="display:inline-block;background:#ff5e1f;color:#fff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 24px;border-radius:999px">Ouvrir Mon équipe</a></p>
    <p style="font-size:12px;color:#6b706e;line-height:1.5;margin:0">Une question ? Répondez simplement à cet email.</p></div></body></html>`;
  try { const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], reply_to: env.EMAIL_REPLY_TO || undefined, subject, html, text: lines.join("\n\n") + `\n\n${origin}/app/` }) });
    if (!r.ok) console.error("tête offerte : email", r.status); } catch (e) { console.error("tête offerte : email", e && e.message); }
}

export async function leadFreeCheck(env) {
  if (!env.DB) return { skipped: "base non branchée" };
  const now = Date.now(), out = { teams: 0, on: 0, off: 0 };
  let ops = 0;
  const rows = (await env.DB.prepare("SELECT t.id AS tid, t.name, u.id, u.email, u.plan, u.stripe_sub, u.lead_free, u.gift_note FROM teams t JOIN users u ON u.id = t.owner_id WHERE t.merged_into IS NULL").all()).results || [];
  for (const h of rows) {
    out.teams++;
    const n = await payersCount(env, h.tid, h.id), want = n >= LEAD_FREE_AT, cur = +h.lead_free || 0;
    if (want && !cur) {
      if (h.stripe_sub && h.plan !== "free" && h.plan !== "offert") {   // abonnement Stripe : prélèvements suspendus
        if (!env.STRIPE_SECRET_KEY || ops >= MAX_STRIPE) continue; ops++;
        try { await stripe(env, "POST", `subscriptions/${h.stripe_sub}`, { pause_collection: { behavior: "void" }, metadata: { lead_free: "1" } }); }
        catch (e) { console.error("tête offerte : pause", e && e.message); continue; }
        await env.DB.prepare("UPDATE users SET lead_free = 1, lead_free_at = ? WHERE id = ?").bind(now, h.id).run();
      } else if (h.plan === "free") {   // version gratuite : accès offert par la règle
        await env.DB.prepare("UPDATE users SET plan = 'offert', gift_until = NULL, gift_note = ?, lead_free = 2, lead_free_at = ? WHERE id = ?").bind(NOTE, now, h.id).run();
      } else continue;   // déjà un accès offert donné à la main : rien à faire
      out.on++;
      await mail(env, h.email, `Équipe « ${h.name} » : votre abonnement est offert`, [`${n} personnes paient Recharge dans votre équipe : bravo !`, `Votre abonnement est désormais offert, sans rien faire. Tout reste comme avant pour vous.`, `Il reste offert tant que votre équipe compte au moins ${LEAD_FREE_AT} personnes qui paient.`]);
    } else if (!want && cur) {
      if (cur === 1) {
        if (!env.STRIPE_SECRET_KEY || ops >= MAX_STRIPE) continue; ops++;
        try { if (h.stripe_sub) await stripe(env, "POST", `subscriptions/${h.stripe_sub}`, { pause_collection: "", metadata: { lead_free: "" } }); }
        catch (e) { console.error("tête offerte : reprise", e && e.message); continue; }
        await env.DB.prepare("UPDATE users SET lead_free = 0, lead_free_at = ? WHERE id = ?").bind(now, h.id).run();
      } else {   // accès offert par la règle : seulement s'il n'a pas été changé entre-temps (abonnement pris, accès donné à la main)
        await env.DB.prepare("UPDATE users SET plan = CASE WHEN plan = 'offert' AND gift_note = ? THEN 'free' ELSE plan END, gift_note = CASE WHEN gift_note = ? THEN NULL ELSE gift_note END, lead_free = 0, lead_free_at = ? WHERE id = ?").bind(NOTE, NOTE, now, h.id).run();
      }
      out.off++;
      const miss = LEAD_FREE_AT - n;
      await mail(env, h.email, `Équipe « ${h.name} » : votre abonnement n'est plus offert`, [`Votre équipe compte maintenant ${n} personne${n > 1 ? "s" : ""} qui paie${n > 1 ? "nt" : ""}. L'abonnement offert demande ${LEAD_FREE_AT} personnes.`,
        cur === 1 ? `Votre abonnement reprend à votre prochaine échéance, au même prix qu'avant. Vous pouvez résilier en ligne à tout moment (Menu › Mon compte).` : `Votre accès revient à la version gratuite, avec tous vos clients.`,
        `Il manque ${miss} personne${miss > 1 ? "s" : ""} : dès ${LEAD_FREE_AT}, votre abonnement est de nouveau offert, tout seul.`]);
    }
  }
  return out;
}
